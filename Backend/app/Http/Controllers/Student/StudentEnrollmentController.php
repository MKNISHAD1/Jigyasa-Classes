<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Enrollment;
use App\Services\CourseAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class StudentEnrollmentController extends Controller
{
    /**
     * Enroll the authenticated student in a free course.
     */
    public function enrollFreeCourse(
        Request $request,
        int $courseId,
        CourseAccessService $accessService
    ) {
        $user = $request->user();

        $course = Course::query()->findOrFail($courseId);

        // Only free courses can use this endpoint.
        if ($course->price === null || (float) $course->price !== 0.0) {
            return response()->json([
                'status' => false,
                'message' => 'This course requires payment.',
            ], 422);
        }

        // Course must be published and not archived.
        if ($course->status !== 'published') {
            return response()->json([
                'status' => false,
                'message' => 'Course is not published.',
            ], 422);
        }

        if ($course->is_archived) {
            return response()->json([
                'status' => false,
                'message' => 'Course is archived.',
            ], 422);
        }

        $result = DB::transaction(function () use (
            $user,
            $course,
            $accessService
        ) {

            // Serialize enrollment attempts for this course.
            $lockedCourse = Course::query()
                ->whereKey($course->id)
                ->lockForUpdate()
                ->firstOrFail();

            // Find any previous enrollment.
            $existing = Enrollment::query()
                ->where('user_id', $user->id)
                ->where('course_id', $lockedCourse->id)
                ->lockForUpdate()
                ->first();

            // Already actively enrolled.
            if (
                $existing
                && $existing->status === Enrollment::STATUS_ACTIVE
                && $existing->cancelled_at === null
            ) {
                return [
                    'enrollment' => $existing,
                    'already_enrolled' => true,
                ];
            }

            // Check eligibility after checking existing enrollment.
            if (!$accessService->canEnroll($user, $lockedCourse)) {
                throw new \RuntimeException(
                    'You are not eligible to enroll in this course.'
                );
            }

            // Reactivate previously cancelled enrollment.
            if ($existing) {
                $existing->update([
                    'status' => Enrollment::STATUS_ACTIVE,
                    'source' => 'free',
                    'enrolled_at' => now(),
                    'cancelled_at' => null,
                ]);

                return [
                    'enrollment' => $existing->fresh(),
                    'already_enrolled' => false,
                ];
            }

            // Create new enrollment.
            $enrollment = Enrollment::create([
                'user_id' => $user->id,
                'course_id' => $lockedCourse->id,
                'source' => 'free',
                'status' => Enrollment::STATUS_ACTIVE,
                'enrolled_at' => now(),
                'cancelled_at' => null,
            ]);

            return [
                'enrollment' => $enrollment,
                'already_enrolled' => false,
            ];
        });

        if ($result['already_enrolled']) {
            return response()->json([
                'status' => true,
                'message' => 'You are already enrolled in this course.',
                'enrollment' => $result['enrollment'],
            ], 200);
        }

        return response()->json([
            'status' => true,
            'message' => 'Successfully enrolled in the course.',
            'enrollment' => $result['enrollment'],
        ], 201);
    }


    /**
     * Get the authenticated student's active courses.
     */
    // public function myCourses(Request $request)
    // {
    //     $user = $request->user();

    //     $enrollments = Enrollment::query()
    //         ->where('user_id', $user->id)
    //         ->where('status', Enrollment::STATUS_ACTIVE)
    //         ->whereNull('cancelled_at')
    //         ->with([
    //             'course.teacher',
    //             'course.category',
    //             'course.thumbnail',
    //         ])
    //         ->latest('enrolled_at')
    //         ->get();

    //     $enrollments->getCollection()->transform(
    //         function ($enrollment) {

    //             $course = $enrollment->course;

    //             // Ignore courses that are no longer available
    //             // because they were permanently removed or soft-deleted.
    //             if (!$course) {
    //                 return null;
    //             }

    //             return [
    //                 'enrollment' => [
    //                     'id' => $enrollment->id,
    //                     'status' => $enrollment->status,
    //                     'source' => $enrollment->source,
    //                     'enrolled_at' => $enrollment->enrolled_at,
    //                 ],

    //                 'course' => [
    //                     'id' => $course->id,
    //                     'title' => $course->title,
    //                     'description' => $course->description,
    //                     'price' => $course->price,
    //                     'status' => $course->status,
    //                     'is_archived' => $course->is_archived,
    //                     'thumbnail' => $course->thumbnail,
    //                     'teacher' => $course->teacher ? [
    //                         'id' => $course->teacher->id,
    //                         'name' => $course->teacher->name,
    //                     ] : null,
    //                     'category' => $course->category ? [
    //                         'id' => $course->category->id,
    //                         'name' => $course->category->name,
    //                     ] : null,
    //                 ],
    //             ];
    //         }
    //     );

    //     $enrollments->setCollection(
    //         $enrollments->getCollection()->filter()->values()
    //     );

    //     return response()->json([
    //         'status' => true,
    //         'enrollments' => $enrollments,
    //     ]);
    // }

    public function myCourses(Request $request)
    {
        $user = $request->user();

        $enrollments = Enrollment::query()
            ->where('user_id', $user->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->whereNull('cancelled_at')
            ->with([
                'course.teacher',
                'course.category',
                'course.thumbnail',
                'course.lessons' => function ($query) {
                    $query->published()
                        ->withCount('media');
                },
            ])
            ->latest('enrolled_at')
            ->get()
            ->filter(fn ($enrollment) => $enrollment->course !== null)
            ->values()
            ->map(function ($enrollment) {

                $course = $enrollment->course;

                return [
                    'enrollment' => [
                        'id' => $enrollment->id,
                        'status' => $enrollment->status,
                        'source' => $enrollment->source,
                        'enrolled_at' => $enrollment->enrolled_at,
                    ],

                    'course' => [
                        'id' => $course->id,
                        'title' => $course->title,
                        'description' => $course->description,
                        'price' => $course->price,
                        'status' => $course->status,
                        'is_archived' => $course->is_archived,
                        'thumbnail' => $course->thumbnail_url,
                        'lessons_count' => $course->lessons->count(),
                        'materials_count' => $course->lessons->sum('media_count'),

                        'teacher' => $course->teacher ? [
                            'id' => $course->teacher->id,
                            'name' => $course->teacher->name,
                        ] : null,

                        'category' => $course->category ? [
                            'id' => $course->category->id,
                            'name' => $course->category->name,
                        ] : null,
                    ],
                ];
            });

        return response()->json([
            'status' => true,
            'enrollments' => $enrollments,
        ]);
    }
}