<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Lesson;
use App\Services\CourseAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class StudentLessonController extends Controller
{
    /**
     * Show an individual lesson to an authorized student.
     */
    public function show(
        Request $request,
        int $courseId,
        int $lessonId,
        CourseAccessService $accessService
    ) {
        $user = Auth::guard('sanctum')->user();

        // Ensure the lesson belongs to the requested course.
        $lesson = Lesson::query()
            ->with('module','course')
            ->where('course_id', $courseId)
            ->findOrFail($lessonId);

        // Verify enrollment or free-preview access.
        if (!$accessService->canAccessLesson($user, $lesson)) {
            return response()->json([
                'status' => false,
                'message' => 'You do not have access to this lesson.',
            ], 403);
        }

        return response()->json([
            'status' => true,
            'lesson' => [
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

                'order' => $lesson->order,
                'duration' => $lesson->duration,
                'is_free_preview' => (bool) $lesson->is_free_preview,
                'status' => $lesson->status,
                'published_at' => $lesson->published_at,

                'module' => [
                    'id' => $lesson->module?->id,
                    'title' => [
                        'en' => $lesson->module?->title ?? 'General',
                        'hi' => $lesson->module?->translateField('title', 'hi')
                            ?? $lesson->module?->title
                            ?? 'General',
                    ],
                ],

                // Only indicate availability.
                // Actual materials are fetched through a separate authorized endpoint.
                'has_materials' => $lesson->media()->exists(),
            ],
        ]);
    }

    /**
    * Generate an authorized Bunny HLS playback URL.
    */
    public function play(
        Request $request,
        int $courseId,
        int $lessonId,
        CourseAccessService $accessService
    ) {
        $user = Auth::guard('sanctum')->user();

        $lesson = Lesson::query()
            ->where('course_id', $courseId)
            ->findOrFail($lessonId);

        // Keep student authorization.
        if (!$accessService->canWatchLesson($user, $lesson)) {
            return response()->json([
                'status' => false,
                'message' => 'You do not have permission to watch this lesson.',
            ], 403);
        }

        if (empty($lesson->bunny_video_url)) {
            return response()->json([
                'status' => false,
                'message' => 'Video is not available yet.',
            ], 409);
        }



        // Use exactly the same signing method as the teacher player.
        $signedUrl = $lesson->generateBunnySignedUrl(
            $lesson->bunny_video_url
        );

                \Log::info('Student HLS URL Debug', [
            'lesson_id' => $lesson->id,
            'original_url' => $lesson->bunny_video_url,
            'signed_url' => $signedUrl,
        ]);

        if (empty($signedUrl)) {
            return response()->json([
                'status' => false,
                'message' => 'Unable to generate video playback URL.',
            ], 502);
        }

        $expiry = (int) env('BUNNY_TOKEN_EXPIRY', 180);

        return response()->json([
            'status' => true,
            'url' => $signedUrl,
            'expires_in' => $expiry,
            'expires_at' => now()->addSeconds($expiry)->toIso8601String(),
        ]);
    }
}