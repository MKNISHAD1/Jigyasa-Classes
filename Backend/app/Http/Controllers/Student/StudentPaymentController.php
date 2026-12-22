<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Payment;
use App\Services\CourseAccessService;
use App\Services\RazorpayService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Log;
use App\Models\Enrollment;
use Illuminate\Support\Facades\DB;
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
        RazorpayService $razorpayService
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

        // Verify against the order ID stored in our database.
        try {
            $razorpayService->verifyPaymentSignature(
                $payment->gateway_order_id,
                $validated['razorpay_payment_id'],
                $validated['razorpay_signature']
            );
        } catch (\Throwable $e) {
            Log::warning('Razorpay signature verification failed.', [
                'payment_id' => $payment->id,
                'user_id' => $user->id,
            ]);

            return response()->json([
                'message' => 'Payment signature verification failed.'
            ], 422);
        }

        // Fetch payment details directly from Razorpay.
        try {
            $gatewayPayment = $razorpayService->fetchPayment(
                $validated['razorpay_payment_id']
            );
        } catch (\Throwable $e) {
            Log::error('Unable to fetch Razorpay payment.', [
                'payment_id' => $payment->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Unable to verify payment with Razorpay. Please retry.'
            ], 502);
        }

        // Confirm that this payment belongs to our stored order.
        if (
            ($gatewayPayment['order_id'] ?? null)
                !== $payment->gateway_order_id
            || ($gatewayPayment['id'] ?? null)
                !== $validated['razorpay_payment_id']
            || (int) ($gatewayPayment['amount'] ?? 0)
                !== (int) $payment->amount
            || ($gatewayPayment['currency'] ?? null)
                !== $payment->currency
        ) {
            Log::warning('Razorpay payment details mismatch.', [
                'payment_id' => $payment->id,
                'user_id' => $user->id,
            ]);

            return response()->json([
                'message' => 'Payment details do not match our order.'
            ], 422);
        }

        // Only captured payments grant course access.
        if (
            ($gatewayPayment['status'] ?? null) !== 'captured'
            || !($gatewayPayment['captured'] ?? false)
        ) {
            return response()->json([
                'message' => 'Payment has not been captured yet. Course access has not been granted.',
                'payment_status' => $gatewayPayment['status'] ?? 'unknown',
            ], 409);
        }

        try {
            $result = DB::transaction(function () use (
                $payment,
                $validated,
                $gatewayPayment
            ) {
                // Lock the payment row to prevent duplicate processing.
                $lockedPayment = Payment::query()
                    ->whereKey($payment->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                // Idempotency: same successful callback.
                if ($lockedPayment->status === Payment::STATUS_PAID) {
                    if (
                        $lockedPayment->gateway_payment_id
                        === $validated['razorpay_payment_id']
                    ) {
                        return [
                            'payment' => $lockedPayment,
                            'enrollment' => $lockedPayment->enrollment,
                            'already_processed' => true,
                        ];
                    }

                    throw new \RuntimeException(
                        'This order has already been paid using another payment.'
                    );
                }

                if ($lockedPayment->status !== Payment::STATUS_PENDING) {
                    throw new \RuntimeException(
                        'This payment is no longer pending.'
                    );
                }

                // Lock the course row while resolving enrollment.
                Course::query()
                    ->whereKey($lockedPayment->course_id)
                    ->lockForUpdate()
                    ->firstOrFail();

                // Find existing enrollment, if any.
                $enrollment = Enrollment::query()
                    ->where('user_id', $lockedPayment->user_id)
                    ->where('course_id', $lockedPayment->course_id)
                    ->lockForUpdate()
                    ->first();

                if ($enrollment) {
                    if ($enrollment->status !== Enrollment::STATUS_ACTIVE) {
                        // Reactivate cancelled enrollment.
                        $enrollment->update([
                            'source' => 'razorpay',
                            'status' => Enrollment::STATUS_ACTIVE,
                            'enrolled_at' => now(),
                            'cancelled_at' => null,
                        ]);
                    } 
                } else {
                    $enrollment = Enrollment::create([
                        'user_id' => $lockedPayment->user_id,
                        'course_id' => $lockedPayment->course_id,
                        'source' => 'razorpay',
                        'status' => Enrollment::STATUS_ACTIVE,
                        'enrolled_at' => now(),
                        'cancelled_at' => null,
                    ]);
                }

                // Mark payment as paid only after all checks pass.
                $lockedPayment->update([
                    'enrollment_id' => $enrollment->id,
                    'gateway_payment_id' => $validated['razorpay_payment_id'],
                    'payment_method' => $gatewayPayment['method'] ?? null,
                    'status' => Payment::STATUS_PAID,
                    'paid_at' => now(),
                    'gateway_response' => [
                        'payment_id' => $gatewayPayment['id'],
                        'order_id' => $gatewayPayment['order_id'],
                        'status' => $gatewayPayment['status'],
                        'method' => $gatewayPayment['method'] ?? null,
                        'captured' => $gatewayPayment['captured'] ?? false,
                    ],
                ]);

                return [
                    'payment' => $lockedPayment->fresh(),
                    'enrollment' => $enrollment,
                    'already_processed' => false,
                ];
            });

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

                    // Database stores amount in paise.
                    'amount_paise' => $verifiedPayment->amount,

                    // Human-readable amount in rupees.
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

        } catch (\RuntimeException $e) {
            return response()->json([
                'message' => $e->getMessage()
            ], 409);

        } catch (\Throwable $e) {
            Log::error('Payment enrollment activation failed.', [
                'payment_id' => $payment->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Payment was received, but enrollment activation needs attention. Please contact support.'
            ], 500);
        }
    }

}