<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Services\CourseAccessService;
use Illuminate\Http\Request;
use App\Models\Enrollment;
use App\Models\Payment;

class StudentCourseController extends Controller
{
    /**
     * View an enrolled course with its full published curriculum.
     */
    public function show(
        Request $request,
        int $courseId,
        CourseAccessService $accessService
    ) {
        $user = $request->user();

        $course = Course::query()
            ->with([
                'thumbnail',
                'teacher',
                'category',
                'subcategory',

                'modules' => function ($query) {
                    $query->with([
                        'lessons' => function ($lessonQuery) {
                            $lessonQuery->published()
                                ->orderBy('order');
                        }
                    ])
                    ->orderBy('order');
                },
            ])
            ->withCount([
                'lessons' => function ($query) {
                    $query->published();
                }
            ])
            ->withSum([
                'lessons as total_duration' => function ($query) {
                    $query->published();
                }
            ], 'duration')
            ->findOrFail($courseId);

        // An active enrollment is required.
        if (!$accessService->canAccessCourse($user, $course)) {
            return response()->json([
                'status' => false,
                'message' => 'You do not have access to this course.',
            ], 403);
        }

        /*
        |--------------------------------------------------------------------------
        | Fetch Active Enrollment
        |--------------------------------------------------------------------------
        */

        $enrollment = Enrollment::query()
            ->where('user_id', $user->id)
            ->where('course_id', $course->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->whereNull('cancelled_at')
            ->first();

        /*
        |--------------------------------------------------------------------------
        | Fetch Associated Successful Payment
        |--------------------------------------------------------------------------
        |
        | A free enrollment has no associated paid transaction.
        | A paid enrollment can have multiple payment records over
        | its lifetime, so retrieve the latest successful payment.
        |
        */

        $payment = null;

        if ($enrollment) {
            $payment = Payment::query()
                ->where('user_id', $user->id)
                ->where('course_id', $course->id)
                ->where('enrollment_id', $enrollment->id)
                ->where('status', Payment::STATUS_PAID)
                ->latest('paid_at')
                ->first();
        }

        /*
        |--------------------------------------------------------------------------
        | Prepare Enrollment Information
        |--------------------------------------------------------------------------
        */

        $enrollmentData = $enrollment ? [
            'id' => $enrollment->id,
            'status' => $enrollment->status,
            'source' => $enrollment->source,
            'enrolled_at' => $enrollment->enrolled_at?->toISOString(),
        ] : null;

        /*
        |--------------------------------------------------------------------------
        | Prepare Payment Information
        |--------------------------------------------------------------------------
        */

        $paymentData = $payment ? [
            'id' => $payment->id,
            'gateway' => $payment->gateway,
            'transaction_id' => $payment->gateway_payment_id,
            'order_id' => $payment->gateway_order_id,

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
        ] : null;

        $modules = $course->modules->map(function ($module) {

            return [
                'id' => $module->id,

                'title' => [
                    'en' => $module->title,
                    'hi' => $module->translateField('title', 'hi')
                        ?? $module->title,
                ],

                'order' => $module->order,

                'lessons_count' => $module->lessons->count(),

                'lessons' => $module->lessons->map(function ($lesson) {

                    return [
                        'id' => $lesson->id,

                        'title' => [
                            'en' => $lesson->title,
                            'hi' => $lesson->translateField('title', 'hi')
                                ?? $lesson->title,
                        ],

                        'description' => [
                            'en' => $lesson->description,
                            'hi' => $lesson->translateField('description', 'hi')
                                ?? $lesson->description,
                        ],

                        'duration' => $lesson->duration,
                        'order' => $lesson->order,
                        'is_free_preview' => $lesson->is_free_preview,
                        'status' => $lesson->status,
                    ];
                })->values(),
            ];
        })->values();

        return response()->json([
            'status' => true,

            'course' => [
                'id' => $course->id,

                'title' => [
                    'en' => $course->title,
                    'hi' => $course->translateField('title', 'hi')
                        ?? $course->title,
                ],

                'description' => [
                    'en' => $course->description,
                    'hi' => $course->translateField('description', 'hi')
                        ?? $course->description,
                ],

                'highlights' => [
                    'en' => $course->highlights,
                    'hi' => $course->translateField('highlights', 'hi')
                        ?? $course->highlights,
                ],

                'price' => $course->price,
                'thumbnail' => $course->thumbnail_url,
                'lessons_count' => $course->lessons_count,
                'total_duration' => $course->total_duration ?? 0,

                'teacher' => $course->teacher,

                'category' => [
                    'id' => $course->category?->id,
                    'name' => [
                        'en' => $course->category?->name,
                        'hi' => $course->category?->translateField('name', 'hi')
                            ?? $course->category?->name,
                    ],
                ],

                'subcategory' => [
                    'id' => $course->subcategory?->id,
                    'name' => [
                        'en' => $course->subcategory?->name,
                        'hi' => $course->subcategory?->translateField('name', 'hi')
                            ?? $course->subcategory?->name,
                    ],
                ],

                'modules' => $modules,
            ],

            'enrollment' => $enrollmentData,
            
            'payment' => $paymentData,
        ]);
    }
}