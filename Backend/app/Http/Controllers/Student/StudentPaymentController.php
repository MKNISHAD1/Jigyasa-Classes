<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\Course;
use App\Models\Enrollment;
use App\Services\CourseAccessService;
use App\Services\PaymentProcessingService;
use App\Services\RazorpayService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Log;
use Throwable;

class StudentPaymentController extends Controller
{
    public function createOrder(
        Request $request,
        int $courseId,
        CourseAccessService $accessService,
        RazorpayService $razorpayService
    ) {
        $user = $request->user();

        // Find an existing, non-deleted course.
        $course = Course::findOrFail($courseId);

        // A paid course must have a valid positive price.
        if ($course->price === null || (float) $course->price <= 0) {
            return response()->json([
                'message' => 'This course does not require payment.'
            ], 422);
        }

        // Check published status, archive status and enrollment.
        if (!$accessService->canEnroll($user, $course)) {
            return response()->json([
                'message' => 'You are not eligible to enroll in this course.'
            ], 403);
        }

        // Convert decimal rupees to integer paise.
        $price = number_format((float) $course->price, 2, '.', '');
        [$rupees, $paise] = explode('.', $price);

        $amount = ((int) $rupees * 100) + (int) $paise;

        if ($amount <= 0) {
            return response()->json([
                'message' => 'Invalid course payment amount.'
            ], 422);
        }

        // Razorpay receipt must be unique.
        $receipt = 'JC' . Str::uuid()->getHex();

        try {
            // Create order through Razorpay.
            $order = $razorpayService->createOrder(
                $amount,
                $receipt,
                [
                    'user_id' => (string) $user->id,
                    'course_id' => (string) $course->id,
                ]
            );

            // Save the order as pending.
            $payment = Payment::create([
                'user_id' => $user->id,
                'course_id' => $course->id,
                'gateway' => 'razorpay',
                'gateway_order_id' => $order['id'],
                'amount' => $amount,
                'currency' => 'INR',
                'payment_method' => null,
                'status' => Payment::STATUS_PENDING,
                'gateway_response' => [
                    'order_id' => $order['id'],
                    'receipt' => $receipt,
                    'status' => $order['status'] ?? 'created',
                ],
            ]);

            return response()->json([
                'message' => 'Payment order created successfully.',

                'payment' => [
                    'id' => $payment->id,
                    'order_id' => $payment->gateway_order_id,
                    'amount' => $payment->amount,
                    'currency' => $payment->currency,
                    'status' => $payment->status,
                ],

                // Public Key ID only. Never return the secret.
                'razorpay_key' => config('services.razorpay.key_id'),
            ], 201);

        } catch (Throwable $e) {

            Log::error('Razorpay order creation failed.', [
                'user_id' => $user->id,
                'course_id' => $course->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Unable to initiate payment. Please try again.'
            ], 502);
        }
    }

    public function verifyPayment(
        Request $request,
        RazorpayService $razorpayService,
        PaymentProcessingService $processingService
    ) {
        $validated = $request->validate([
            'razorpay_order_id' => ['required', 'string', 'max:100'],
            'razorpay_payment_id' => ['required', 'string', 'max:100'],
            'razorpay_signature' => ['required', 'string', 'max:255'],
        ]);

        $user = $request->user();

        // Find the order belonging to this student.
        $payment = Payment::query()
            ->where('gateway_order_id', $validated['razorpay_order_id'])
            ->where('user_id', $user->id)
            ->where('gateway', 'razorpay')
            ->first();

        if (!$payment) {
            return response()->json([
                'message' => 'Payment order not found.'
            ], 404);
        }

        // Verify checkout signature against our stored order ID.
        try {
            $razorpayService->verifyPaymentSignature(
                $payment->gateway_order_id,
                $validated['razorpay_payment_id'],
                $validated['razorpay_signature']
            );
        } catch (Throwable $e) {
            Log::warning('Razorpay signature verification failed.', [
                'payment_id' => $payment->id,
                'user_id' => $user->id,
            ]);

            return response()->json([
                'message' => 'Payment signature verification failed.'
            ], 422);
        }

        // Fetch the actual transaction from Razorpay.
        try {
            $gatewayPayment = $razorpayService->fetchPayment(
                $validated['razorpay_payment_id']
            );

            // Convert Razorpay SDK entity into a plain PHP array.
            $gatewayPaymentData = json_decode(
                json_encode($gatewayPayment, JSON_THROW_ON_ERROR),
                true,
                512,
                JSON_THROW_ON_ERROR
            );

        } catch (Throwable $e) {
            Log::error('Unable to fetch or decode Razorpay payment.', [
                'payment_id' => $payment->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Unable to verify payment with Razorpay. Please retry.'
            ], 502);
        }

        // Do not activate enrollment until Razorpay confirms capture.
        if (
            ($gatewayPaymentData['status'] ?? null) !== 'captured'
            || !in_array(
                $gatewayPaymentData['captured'] ?? false,
                [true, 1, '1'],
                true
            )
        ) {
            Log::info('Razorpay payment is not captured yet.', [
                'payment_id' => $payment->id,
                'gateway_payment_id' => $validated['razorpay_payment_id'],
                'gateway_status' => $gatewayPaymentData['status'] ?? null,
            ]);

            return response()->json([
                'status' => false,
                'message' => 'Payment has not been captured yet. Please wait for confirmation before trying again.',
                'payment_status' => $payment->status,
                'enrollment_status' => null,
                'payment_pending' => true,
            ], 202);
        }

        // Process the verified gateway transaction centrally.
        try {
            $result = $processingService->processCapturedPayment(
                $payment->id,
                $gatewayPaymentData,
                'checkout'
            );

            // A captured transaction against an already-paid or
            // otherwise non-pending order needs reconciliation.
            if ($result['requires_reconciliation']) {
                Log::critical('Razorpay captured payment requires reconciliation.', [
                    'payment_id' => $payment->id,
                    'attempt_id' => $result['attempt']->id,
                    'gateway_payment_id' => $validated['razorpay_payment_id'],
                    'duplicate_capture' => $result['duplicate_capture'],
                ]);

                return response()->json([
                    'status' => false,
                    'message' => 'Payment was captured but requires reconciliation. Please contact support.',
                    'payment_status' => $result['payment']->status,
                    'reconciliation_required' => true,
                ], 409);
            }

            $verifiedPayment = $result['payment']->fresh();

            $verifiedEnrollment = $result['enrollment']
                ? $result['enrollment']->fresh()
                : null;

            if (!$verifiedPayment || !$verifiedEnrollment) {
                throw new \RuntimeException(
                    'Payment or enrollment details could not be retrieved.'
                );
            }

            return response()->json([
                'status' => true,

                'message' => 'Payment verified successfully. Course enrollment is active.',

                'payment_status' => $verifiedPayment->status,

                'enrollment_status' => $verifiedEnrollment->status,

                'already_processed' => $result['already_processed'],

                'payment' => [
                    'id' => $verifiedPayment->id,
                    'gateway' => $verifiedPayment->gateway,
                    'transaction_id' => $verifiedPayment->gateway_payment_id,
                    'order_id' => $verifiedPayment->gateway_order_id,

                    'amount_paise' => $verifiedPayment->amount,

                    'amount' => number_format(
                        $verifiedPayment->amount / 100,
                        2,
                        '.',
                        ''
                    ),

                    'currency' => $verifiedPayment->currency,
                    'method' => $verifiedPayment->payment_method,
                    'status' => $verifiedPayment->status,
                    'paid_at' => $verifiedPayment->paid_at?->toISOString(),
                ],

                'enrollment' => [
                    'id' => $verifiedEnrollment->id,
                    'status' => $verifiedEnrollment->status,
                    'source' => $verifiedEnrollment->source,
                    'enrolled_at' => $verifiedEnrollment->enrolled_at?->toISOString(),
                ],

            ], 200);

        } catch (Throwable $e) {
            Log::error('Central payment processing failed.', [
                'payment_id' => $payment->id,
                'gateway_payment_id' => $validated['razorpay_payment_id'],
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Payment verification or enrollment activation needs attention. Please retry or contact support.'
            ], 500);
        }
    }

    public function paymentStatus(
        Request $request,
        string $orderId
    ) {
        $user = $request->user();

        // Find only this student's Razorpay payment order.
        $payment = Payment::query()
            ->with('enrollment')
            ->where('gateway_order_id', $orderId)
            ->where('user_id', $user->id)
            ->where('gateway', 'razorpay')
            ->first();

        if (!$payment) {
            return response()->json([
                'status' => false,
                'message' => 'Payment order not found.',
            ], 404);
        }

        $enrollment = $payment->enrollment;

        // A paid payment must have an active enrollment.
        if (
            $payment->status === Payment::STATUS_PAID &&
            (!$enrollment || $enrollment->status !== 'active')
        ) {
            return response()->json([
                'status' => false,
                'message' => 'Payment was received, but enrollment requires attention.',
                'payment_status' => $payment->status,
                'enrollment_status' => $enrollment?->status,
                'confirmation_required' => true,
            ], 409);
        }

        return response()->json([
            'status' => true,
            'message' => 'Payment status retrieved successfully.',

            'payment_status' => $payment->status,

            'enrollment_status' => $enrollment?->status,

            'payment' => [
                'id' => $payment->id,
                'gateway' => $payment->gateway,
                'order_id' => $payment->gateway_order_id,
                'transaction_id' => $payment->gateway_payment_id,
                'amount_paise' => $payment->amount,
                'amount' => number_format(
                    $payment->amount / 100,
                    2,
                    '.',
                    ''
                ),
                'currency' => $payment->currency,
                'method' => $payment->payment_method,
                'status' => $payment->status,
                'paid_at' => $payment->paid_at?->toISOString(),
            ],

            'enrollment' => $enrollment ? [
                'id' => $enrollment->id,
                'status' => $enrollment->status,
                'source' => $enrollment->source,
                'enrolled_at' => $enrollment->enrolled_at?->toISOString(),
            ] : null,
        ], 200);
    }

}