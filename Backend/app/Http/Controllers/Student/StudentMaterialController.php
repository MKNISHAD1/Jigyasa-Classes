<?php

namespace App\Http\Controllers\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Lesson;
use App\Models\Media;
use App\Services\CourseAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

class StudentMaterialController extends Controller
{
    /**
     * List materials available to the requester.
     */
    public function index(
        Request $request,
        int $courseId,
        int $lessonId,
        CourseAccessService $accessService
    ) {
        $lesson = Lesson::query()
            ->with('course')
            ->where('course_id', $courseId)
            ->findOrFail($lessonId);

        if (!$accessService->canAccessLessonMaterials(
            $request->user('sanctum'),
            $lesson
        )) {
            return response()->json([
                'status' => false,
                'message' => 'Materials are available to enrolled students only.',
            ], 403);
        }

        $materials = $lesson->media()
            ->get()
            ->map(fn ($file) => [
                'id' => $file->id,
                'name' => $file->original_name
                    ?? basename(parse_url($file->url, PHP_URL_PATH)),
            ]);

        return response()->json([
            'status' => true,
            'materials' => $materials,
        ]);
    }

    /**
     * Generate an authorized Bunny CDN URL.
     */
    public function viewFile(
        Request $request,
        int $courseId,
        int $lessonId,
        int $materialId,
        CourseAccessService $accessService
    ) {
        $lesson = Lesson::query()
            ->with('course')
            ->where('course_id', $courseId)
            ->findOrFail($lessonId);

        $media = $lesson->media()
            ->whereKey($materialId)
            ->firstOrFail();

        if (!$accessService->canDownloadMaterial(
            $request->user('sanctum'),
            $lesson,
            $media
        )) {
            return response()->json([
                'status' => false,
                'message' => 'You do not have permission to access this material.',
            ], 403);
        }

        $path = parse_url($media->url, PHP_URL_PATH);

        if (!$path) {
            return response()->json([
                'status' => false,
                'message' => 'Invalid material URL.',
            ], 500);
        }

        $signedUrl = $lesson->generateBunnySignedUrl($path);

        return response()->json([
            'status' => true,
            'download_url' => $signedUrl,
            'name' => $media->original_name
                ?? basename($path),
            'expires_in' => (int) env('BUNNY_TOKEN_EXPIRY', 600),
        ]);
    }

    /**
     * Download  Mateerial from an authorized Bunny CDN URL.
     */

    public function downloadFile(
    Request $request,
    int $courseId,
    int $lessonId,
    int $materialId,
    CourseAccessService $accessService
    ) {
        $lesson = Lesson::query()
            ->with('course')
            ->where('course_id', $courseId)
            ->findOrFail($lessonId);

        $media = $lesson->media()
            ->whereKey($materialId)
            ->firstOrFail();

        if (!$accessService->canDownloadMaterial(
            $request->user('sanctum'),
            $lesson,
            $media
        )) {
            return response()->json([
                'status' => false,
                'message' => 'You do not have permission to download this material.',
            ], 403);
        }

        $path = parse_url($media->url, PHP_URL_PATH);

        if (!$path) {
            return response()->json([
                'status' => false,
                'message' => 'Invalid material URL.',
            ], 500);
        }

        $signedUrl = $lesson->generateBunnySignedUrl($path);

        $upstream = Http::timeout(120)
            ->withOptions(['stream' => true])
            ->get($signedUrl);

        if (!$upstream->successful()) {
            return response()->json([
                'status' => false,
                'message' => 'Failed to download material.',
                'bunny_status' => $upstream->status(),
            ], 502);
        }

        $fileName = $media->original_name ?: basename($path);

        $stream = $upstream->toPsrResponse()->getBody();

        return response()->streamDownload(
            function () use ($stream) {
                while (!$stream->eof()) {
                    echo $stream->read(8192);
                    flush();
                }
            },
            $fileName,
            [
                'Content-Type' => $upstream->header(
                    'Content-Type',
                    'application/octet-stream'
                ),
            ]
        );
    }
}