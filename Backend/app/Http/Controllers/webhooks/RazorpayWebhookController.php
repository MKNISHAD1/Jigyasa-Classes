<?php

namespace App\Http\Controllers\Webhooks;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\WebhookEvent;
use App\Services\PaymentProcessingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class RazorpayWebhookController extends Controller
{
    public function handle(
        Request $request,
        PaymentProcessingService $processingService
    ) {
        $rawBody = $request->getContent();

        $signature = $request->header('X-Razorpay-Signature');
        $eventId = $request->header('x-razorpay-event-id');

        $secret = config('services.razorpay.webhook_secret');

        if (!$secret) {
            Log::critical('Razorpay webhook secret is not configured.');

            return response()->json([
                'message' => 'Webhook configuration error.',
            ], 500);
        }

        if (!$signature || !$eventId) {
            return response()->json([
                'message' => 'Missing webhook signature or event ID.',
            ], 400);
        }

        // Verify signature against the exact raw request body.
        $expectedSignature = hash_hmac(
            'sha256',
            $rawBody,
            $secret
        );

        if (!hash_equals($expectedSignature, $signature)) {
            Log::warning('Razorpay webhook signature verification failed.', [
                'event_id' => $eventId,
            ]);

            return response()->json([
                'message' => 'Invalid webhook signature.',
            ], 401);
        }

        // Decode only after signature verification.
        try {
            $payload = json_decode(
                $rawBody,
                true,
                512,
                JSON_THROW_ON_ERROR
            );
        } catch (Throwable $e) {
            Log::warning('Invalid JSON received in signed Razorpay webhook.', [
                'event_id' => $eventId,
            ]);

            return response()->json([
                'message' => 'Invalid webhook payload.',
            ], 400);
        }

        if (!is_array($payload)) {
            return response()->json([
                'message' => 'Invalid webhook payload.',
            ], 400);
        }

        $eventType = $payload['event'] ?? null;

        if (!is_string($eventType) || $eventType === '') {
            return response()->json([
                'message' => 'Webhook event type is missing.',
            ], 400);
        }

        // Extract Razorpay payment entity.
        $gatewayPayment = $payload['payload']['payment']['entity'] ?? null;

        if (
            in_array($eventType, [
                'payment.captured',
                'payment.failed',
            ], true)
            && !is_array($gatewayPayment)
        ) {
            return response()->json([
                'message' => 'Payment entity is missing.',
            ], 400);
        }

        // Persist the event.
        try {
            $event = WebhookEvent::firstOrCreate(
                ['gateway_event_id' => $eventId],
                [
                    'event_type' => $eventType,
                    'signature_verified' => true,
                    'processing_status' => WebhookEvent::STATUS_RECEIVED,
                    'processing_attempts' => 0,
                    'raw_body' => $rawBody,
                    'payload' => $payload,
                    'received_at' => now(),
                ]
            );
        } catch (Throwable $e) {
            Log::error('Unable to persist Razorpay webhook event.', [
                'event_id' => $eventId,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Unable to persist webhook event.',
            ], 500);
        }

        // Prevent reuse of an event ID with a different payload.
        if (
            $event->event_type !== $eventType
            || $event->payload != $payload
        ) {
            Log::critical('Razorpay webhook event ID collision detected.', [
                'event_id' => $eventId,
                'stored_event_type' => $event->event_type,
                'incoming_event_type' => $eventType,
            ]);

            return response()->json([
                'message' => 'Webhook event ID conflict.',
            ], 409);
        }

        // This request owns a processing attempt only after reservation.
        $processingAttempt = null;

        try {
            // Reserve an attempt in a separately committed transaction.
            $processingAttempt = DB::transaction(function () use ($event) {
                $lockedEvent = WebhookEvent::query()
                    ->whereKey($event->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                if (in_array($lockedEvent->processing_status, [
                    WebhookEvent::STATUS_PROCESSED,
                    WebhookEvent::STATUS_IGNORED,
                    WebhookEvent::STATUS_PROCESSING,
                ], true)) {
                    return null;
                }

                // Stop automatic retries after the configured maximum.
                if (
                    $lockedEvent->processing_attempts
                    >= WebhookEvent::MAX_PROCESSING_ATTEMPTS
                ) {
                    return -1;
                }

                $nextAttempt = $lockedEvent->processing_attempts + 1;

                $lockedEvent->update([
                    'processing_status' => WebhookEvent::STATUS_PROCESSING,
                    'processing_attempts' => $nextAttempt,
                    'processing_started_at' => now(),
                    'processed_at' => null,
                    'last_error' => null,
                    'failed_at' => null,
                ]);

                return $nextAttempt;
            });

            // Already completed or another request owns processing.
            if ($processingAttempt === null) {
                return response()->json([
                    'status' => true,
                    'message' => 'Webhook already processed or processing.',
                ], 200);
            }

            if ($processingAttempt === -1) {
                Log::critical(
                    'Razorpay webhook reached maximum processing attempts.',
                    [
                        'event_id' => $eventId,
                        'max_attempts' => WebhookEvent::MAX_PROCESSING_ATTEMPTS,
                    ]
                );

                return response()->json([
                    'status' => true,
                    'message' => 'Webhook retry limit reached. Manual reconciliation required.',
                ], 200);
            }

            // Process payment in a separate transaction.
            $didProcess = DB::transaction(function () use (
                $event,
                $eventType,
                $gatewayPayment,
                $processingService,
                $processingAttempt
            ) {
                $lockedEvent = WebhookEvent::query()
                    ->whereKey($event->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                // Verify that this request still owns the attempt.
                if (
                    $lockedEvent->processing_status !== WebhookEvent::STATUS_PROCESSING
                    || $lockedEvent->processing_attempts !== $processingAttempt
                ) {
                    return false;
                }

                // Ignore unsupported event types.
                if (!in_array($eventType, [
                    'payment.captured',
                    'payment.failed',
                ], true)) {
                    $lockedEvent->update([
                        'processing_status' => WebhookEvent::STATUS_IGNORED,
                        'processed_at' => now(),
                        'processing_started_at' => null,
                        'last_error' => null,
                    ]);

                    return true;
                }

                $gatewayOrderId = $gatewayPayment['order_id'] ?? null;
                $gatewayPaymentId = $gatewayPayment['id'] ?? null;

                if (!$gatewayOrderId || !$gatewayPaymentId) {
                    throw new RuntimeException(
                        'Webhook payment is missing its order ID or payment ID.'
                    );
                }

                $payment = Payment::query()
                    ->where('gateway_order_id', $gatewayOrderId)
                    ->where('gateway', 'razorpay')
                    ->first();

                if (!$payment) {
                    throw new RuntimeException(
                        'No local payment order matches the Razorpay webhook.'
                    );
                }

                $lockedEvent->update([
                    'payment_record_id' => $payment->id,
                    'gateway_order_id' => $gatewayOrderId,
                    'gateway_payment_id' => $gatewayPaymentId,
                ]);

                if ($eventType === 'payment.captured') {
                    $result = $processingService->processCapturedPayment(
                        $payment->id,
                        $gatewayPayment,
                        'webhook'
                    );

                    if ($result['requires_reconciliation']) {
                        Log::critical(
                            'Razorpay webhook captured payment requires reconciliation.',
                            [
                                'webhook_event_id' => $lockedEvent->id,
                                'payment_id' => $payment->id,
                                'attempt_id' => $result['attempt']->id,
                            ]
                        );
                    }
                }

                if ($eventType === 'payment.failed') {
                    $processingService->processFailedPayment(
                        $payment->id,
                        $gatewayPayment,
                        'webhook'
                    );
                }

                $lockedEvent->update([
                    'processing_status' => WebhookEvent::STATUS_PROCESSED,
                    'processed_at' => now(),
                    'processing_started_at' => null,
                    'last_error' => null,
                ]);

                return true;
            });

            // Ownership changed before processing could complete.
            if (!$didProcess) {
                Log::warning('Razorpay webhook processing ownership changed.', [
                    'event_id' => $eventId,
                    'attempt' => $processingAttempt,
                ]);

                return response()->json([
                    'status' => true,
                    'message' => 'Webhook processing ownership changed.',
                ], 200);
            }

            return response()->json([
                'status' => true,
                'message' => 'Webhook received.',
            ], 200);

        } catch (Throwable $e) {
            // Only the request that owns this attempt may mark it failed.
            try {
                if ($processingAttempt !== null) {
                    WebhookEvent::query()
                        ->whereKey($event->id)
                        ->where(
                            'processing_status',
                            WebhookEvent::STATUS_PROCESSING
                        )
                        ->where('processing_attempts', $processingAttempt)
                        ->update([
                            'processing_status' => WebhookEvent::STATUS_FAILED,
                            'processing_started_at' => null,
                            'failed_at' => now(),
                            'last_error' => $e->getMessage(),
                        ]);
                }
            } catch (Throwable $updateException) {
                Log::critical('Unable to update failed webhook event.', [
                    'event_id' => $eventId,
                    'error' => $updateException->getMessage(),
                ]);
            }

            Log::error('Razorpay webhook processing failed.', [
                'event_id' => $eventId,
                'event_type' => $eventType,
                'attempt' => $processingAttempt,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Webhook processing failed. Please retry.',
            ], 500);
        }
    }
}