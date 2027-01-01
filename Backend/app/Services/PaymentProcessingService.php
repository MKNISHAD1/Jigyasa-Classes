<?php

namespace App\Services;

use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Payment;
use App\Models\PaymentAttempt;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class PaymentProcessingService
{

    public function __construct(
        private EnrollmentContentSnapshotService $snapshotService
    ) {}

    /**
     * Process a gateway-confirmed captured payment.
     *
     * Shared by checkout verification and webhook processing.
     */
    public function processCapturedPayment(
        int $paymentId,
        array $gatewayPayment,
        string $source
    ): array {
        if (!in_array($source, ['checkout', 'webhook'], true)) {
            throw new RuntimeException('Invalid payment processing source.');
        }

        return DB::transaction(function () use (
            $paymentId,
            $gatewayPayment,
            $source
        ) {
            // Lock the local order first.
            $payment = Payment::query()
                ->whereKey($paymentId)
                ->lockForUpdate()
                ->firstOrFail();

            $this->validateGatewayPayment($payment, $gatewayPayment);

            $gatewayPaymentId = $gatewayPayment['id'];

            // Find the gateway transaction, if already recorded.
            $attempt = PaymentAttempt::query()
                ->where('gateway_payment_id', $gatewayPaymentId)
                ->lockForUpdate()
                ->first();

            if ($attempt && $attempt->payment_id !== $payment->id) {
                throw new RuntimeException(
                    'Gateway payment is already associated with another order.'
                );
            }

            // Create an attempt if this is the first time we see this payment.
            if (!$attempt) {
                $attempt = new PaymentAttempt();
                $attempt->payment_id = $payment->id;
                $attempt->gateway_payment_id = $gatewayPaymentId;
                $attempt->amount = (int) $gatewayPayment['amount'];
                $attempt->currency = $gatewayPayment['currency'];
                $attempt->status = PaymentAttempt::STATUS_PENDING;
            }

            // A refunded attempt must never silently become captured again.
            if ($attempt->status === PaymentAttempt::STATUS_REFUNDED) {
                return $this->markForReconciliation(
                    $payment,
                    $attempt,
                    'A captured event was received for an already-refunded attempt.'
                );
            }

            // Preserve existing attempt details while recording the latest
            // gateway response.
            $attemptResponse = array_merge(
                $attempt->gateway_response ?? [],
                $gatewayPayment
            );

            $attempt->amount = (int) $gatewayPayment['amount'];
            $attempt->currency = $gatewayPayment['currency'];
            $attempt->status = PaymentAttempt::STATUS_CAPTURED;
            $attempt->payment_method = $gatewayPayment['method'] ?? $attempt->payment_method;
            $attempt->captured_at = $attempt->captured_at ?? now();
            $attempt->gateway_response = $attemptResponse;
            $attempt->save();

            // The same transaction has already paid this order.
            if (
                $payment->status === Payment::STATUS_PAID
                && $payment->gateway_payment_id === $gatewayPaymentId
            ) {
                $enrollment = Enrollment::query()
                    ->whereKey($payment->enrollment_id)
                    ->where('user_id', $payment->user_id)
                    ->where('course_id', $payment->course_id)
                    ->where('status', Enrollment::STATUS_ACTIVE)
                    ->whereNull('cancelled_at')
                    ->first();

                if (!$enrollment) {
                    return $this->markForReconciliation(
                        $payment,
                        $attempt,
                        'Payment is marked paid, but its active enrollment is missing.'
                    );
                }

                return [
                    'payment' => $payment->fresh(),
                    'attempt' => $attempt->fresh(),
                    'enrollment' => $enrollment,
                    'already_processed' => true,
                    'duplicate_capture' => false,
                    'requires_reconciliation' => false,
                ];
            }

            // Another transaction has already paid this order.
            // Preserve this captured attempt without replacing the original.
            if ($payment->status === Payment::STATUS_PAID) {
                return $this->markForReconciliation(
                    $payment,
                    $attempt,
                    'Another captured transaction already paid this order.'
                );
            }

            // Never automatically reopen a failed or refunded local order.
            if ($payment->status !== Payment::STATUS_PENDING) {
                return $this->markForReconciliation(
                    $payment,
                    $attempt,
                    'Captured payment received for a non-pending local order. Current status: '
                        . $payment->status
                );
            }

            // Lock the course while resolving the student's enrollment.
            Course::query()
                ->whereKey($payment->course_id)
                ->lockForUpdate()
                ->firstOrFail();

            $enrollment = Enrollment::query()
                ->where('user_id', $payment->user_id)
                ->where('course_id', $payment->course_id)
                ->lockForUpdate()
                ->first();


            $shouldCreateSnapshot = false;

            if ($enrollment) {
                // Reactivate an existing cancelled/inactive enrollment.
                if (
                    $enrollment->status !== Enrollment::STATUS_ACTIVE
                    || $enrollment->cancelled_at !== null
                ) {
                    $enrollment->update([
                        'source' => 'razorpay',
                        'status' => Enrollment::STATUS_ACTIVE,
                        'enrolled_at' => now(),
                        'cancelled_at' => null,
                    ]);

                    $shouldCreateSnapshot = true;
                }
            } else {
                $enrollment = Enrollment::create([
                    'user_id' => $payment->user_id,
                    'course_id' => $payment->course_id,
                    'source' => 'razorpay',
                    'status' => Enrollment::STATUS_ACTIVE,
                    'enrolled_at' => now(),
                    'cancelled_at' => null,
                ]);

                $shouldCreateSnapshot = true;
            }

            if ($shouldCreateSnapshot) {
                $this->snapshotService->createForEnrollment($enrollment->id);
            }

            // Preserve the original order response and add payment details.
            $gatewayResponse = $payment->gateway_response ?? [];

            $gatewayResponse['payment'] = $gatewayPayment;
            $gatewayResponse['verification_source'] = $source;

            // Mark the local order paid only after all checks and enrollment
            // operations have succeeded.
            $payment->update([
                'enrollment_id' => $enrollment->id,
                'gateway_payment_id' => $gatewayPaymentId,
                'payment_method' => $gatewayPayment['method'] ?? null,
                'status' => Payment::STATUS_PAID,
                'paid_at' => now(),
                'gateway_response' => $gatewayResponse,
            ]);

            return [
                'payment' => $payment->fresh(),
                'attempt' => $attempt->fresh(),
                'enrollment' => $enrollment->fresh(),
                'already_processed' => false,
                'duplicate_capture' => false,
                'requires_reconciliation' => false,
            ];
        });
    }

    /**
     * Record a gateway-confirmed failed payment attempt.
     *
     * This does not mark the entire payment order as failed.
     */
    public function processFailedPayment(
        int $paymentId,
        array $gatewayPayment,
        string $source
    ): array {
        if (!in_array($source, ['webhook'], true)) {
            throw new RuntimeException('Invalid failed-payment processing source.');
        }

        return DB::transaction(function () use (
            $paymentId,
            $gatewayPayment,
            $source
        ) {
            $payment = Payment::query()
                ->whereKey($paymentId)
                ->lockForUpdate()
                ->firstOrFail();

            // Validate the gateway transaction against our stored order.
            if (
                ($gatewayPayment['order_id'] ?? null) !== $payment->gateway_order_id
                || empty($gatewayPayment['id'])
                || !is_string($gatewayPayment['id'])
                || (int) ($gatewayPayment['amount'] ?? 0) !== (int) $payment->amount
                || ($gatewayPayment['currency'] ?? null) !== $payment->currency
                || ($gatewayPayment['status'] ?? null) !== 'failed'
            ) {
                throw new RuntimeException(
                    'Failed gateway payment details do not match the stored order.'
                );
            }

            $gatewayPaymentId = $gatewayPayment['id'];

            $attempt = PaymentAttempt::query()
                ->where('gateway_payment_id', $gatewayPaymentId)
                ->lockForUpdate()
                ->first();

            if ($attempt && $attempt->payment_id !== $payment->id) {
                throw new RuntimeException(
                    'Gateway payment is already associated with another order.'
                );
            }

            if (!$attempt) {
                $attempt = new PaymentAttempt();
                $attempt->payment_id = $payment->id;
                $attempt->gateway_payment_id = $gatewayPaymentId;
            }

            // Never downgrade a captured or refunded transaction.
            if (in_array($attempt->status, [
                PaymentAttempt::STATUS_CAPTURED,
                PaymentAttempt::STATUS_REFUNDED,
            ], true)) {
                return [
                    'payment' => $payment->fresh(),
                    'attempt' => $attempt->fresh(),
                    'already_processed' => true,
                    'ignored' => true,
                ];
            }

            $attemptResponse = array_merge(
                $attempt->gateway_response ?? [],
                $gatewayPayment
            );

            $attempt->amount = (int) $gatewayPayment['amount'];
            $attempt->currency = $gatewayPayment['currency'];
            $attempt->status = PaymentAttempt::STATUS_FAILED;
            $attempt->payment_method = $gatewayPayment['method']
                ?? $attempt->payment_method;

            $attempt->error_code = $gatewayPayment['error_code'] ?? null;
            $attempt->error_description = $gatewayPayment['error_description'] ?? null;
            $attempt->error_source = $gatewayPayment['error_source'] ?? null;
            $attempt->error_reason = $gatewayPayment['error_reason'] ?? null;

            $attempt->failed_at = $attempt->failed_at ?? now();
            $attempt->gateway_response = $attemptResponse;
            $attempt->save();

            return [
                'payment' => $payment->fresh(),
                'attempt' => $attempt->fresh(),
                'already_processed' => false,
                'ignored' => false,
            ];
        });
    }

    /**
     * Preserve the captured attempt and flag cases requiring manual review.
     */
    private function markForReconciliation(
        Payment $payment,
        PaymentAttempt $attempt,
        string $reason
    ): array {
        $response = $attempt->gateway_response ?? [];

        $response['reconciliation'] = [
            'required' => true,
            'reason' => $reason,
            'flagged_at' => now()->toISOString(),
        ];

        $attempt->gateway_response = $response;
        $attempt->save();

        return [
            'payment' => $payment->fresh(),
            'attempt' => $attempt->fresh(),
            'enrollment' => $payment->enrollment,
            'already_processed' => false,
            'duplicate_capture' => $payment->status === Payment::STATUS_PAID,
            'requires_reconciliation' => true,
        ];
    }

    /**
     * Validate gateway payment against our stored order.
     */
    private function validateGatewayPayment(
        Payment $payment,
        array $gatewayPayment
    ): void {
        if (
            ($gatewayPayment['order_id'] ?? null) !== $payment->gateway_order_id
            || empty($gatewayPayment['id'])
            || !is_string($gatewayPayment['id'])
            || (int) ($gatewayPayment['amount'] ?? 0) !== (int) $payment->amount
            || ($gatewayPayment['currency'] ?? null) !== $payment->currency
        ) {
            throw new RuntimeException(
                'Gateway payment details do not match the stored order.'
            );
        }

        if (
            ($gatewayPayment['status'] ?? null) !== 'captured'
            || !in_array($gatewayPayment['captured'] ?? false, [true, 1, '1'], true)
        ) {
            throw new RuntimeException(
                'Gateway payment has not been captured.'
            );
        }
    }
}