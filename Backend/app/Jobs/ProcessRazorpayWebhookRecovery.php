<?php

namespace App\Jobs;

use App\Models\Payment;
use App\Models\WebhookEvent;
use App\Services\PaymentProcessingService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class ProcessRazorpayWebhookRecovery implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public int $timeout = 120;

    public bool $failOnTimeout = true;

    public function __construct(
        public int $eventId,
        public int $processingAttempt
    ) {
    }

    public function handle(
        PaymentProcessingService $processingService
    ): void {
        try {
            $didProcess = DB::transaction(function () use (
                $processingService
            ) {
                $event = WebhookEvent::query()
                    ->whereKey($this->eventId)
                    ->lockForUpdate()
                    ->firstOrFail();

                // Ensure this recovery job still owns the event.
                if (
                    $event->processing_status !== WebhookEvent::STATUS_PROCESSING
                    || $event->processing_attempts !== $this->processingAttempt
                ) {
                    return false;
                }

                // Always use the original persisted payload.
                $payload = $event->payload;
                $eventType = $event->event_type;

                if (!is_array($payload)) {
                    throw new RuntimeException(
                        'Stored Razorpay webhook payload is invalid.'
                    );
                }

                // Ignore unsupported event types.
                if (!in_array($eventType, [
                    'payment.captured',
                    'payment.failed',
                ], true)) {
                    $event->update([
                        'processing_status' => WebhookEvent::STATUS_IGNORED,
                        'processed_at' => now(),
                        'processing_started_at' => null,
                        'last_error' => null,
                    ]);

                    return true;
                }

                $gatewayPayment =
                    $payload['payload']['payment']['entity'] ?? null;

                if (!is_array($gatewayPayment)) {
                    throw new RuntimeException(
                        'Stored webhook payment entity is missing.'
                    );
                }

                $gatewayOrderId = $gatewayPayment['order_id'] ?? null;
                $gatewayPaymentId = $gatewayPayment['id'] ?? null;

                if (
                    !$gatewayOrderId
                    || !$gatewayPaymentId
                ) {
                    throw new RuntimeException(
                        'Stored webhook payment is missing its order ID or payment ID.'
                    );
                }

                $payment = Payment::query()
                    ->where('gateway_order_id', $gatewayOrderId)
                    ->where('gateway', 'razorpay')
                    ->first();

                if (!$payment) {
                    throw new RuntimeException(
                        'No local payment order matches the stored Razorpay webhook.'
                    );
                }

                $event->update([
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
                            'Recovered Razorpay captured payment requires reconciliation.',
                            [
                                'webhook_event_id' => $event->id,
                                'payment_id' => $payment->id,
                                'attempt_id' => $result['attempt']->id,
                            ]
                        );
                    }
                } elseif ($eventType === 'payment.failed') {
                    $processingService->processFailedPayment(
                        $payment->id,
                        $gatewayPayment,
                        'webhook'
                    );
                }

                $event->update([
                    'processing_status' => WebhookEvent::STATUS_PROCESSED,
                    'processed_at' => now(),
                    'processing_started_at' => null,
                    'last_error' => null,
                ]);

                return true;
            });

            if (!$didProcess) {
                Log::warning(
                    'Razorpay recovery job no longer owns the webhook event.',
                    [
                        'event_id' => $this->eventId,
                        'attempt' => $this->processingAttempt,
                    ]
                );
            }
        } catch (Throwable $e) {
            // Only the current owner may mark this event failed.
            try {
                WebhookEvent::query()
                    ->whereKey($this->eventId)
                    ->where(
                        'processing_status',
                        WebhookEvent::STATUS_PROCESSING
                    )
                    ->where(
                        'processing_attempts',
                        $this->processingAttempt
                    )
                    ->update([
                        'processing_status' => WebhookEvent::STATUS_FAILED,
                        'processing_started_at' => null,
                        'failed_at' => now(),
                        'last_error' => $e->getMessage(),
                    ]);
            } catch (Throwable $updateException) {
                Log::critical(
                    'Unable to mark recovered Razorpay webhook as failed.',
                    [
                        'event_id' => $this->eventId,
                        'error' => $updateException->getMessage(),
                    ]
                );
            }

            Log::error('Razorpay webhook recovery processing failed.', [
                'event_id' => $this->eventId,
                'attempt' => $this->processingAttempt,
                'error' => $e->getMessage(),
            ]);

            // Let Laravel record this failed queue job.
            throw $e;
        }
    }
}