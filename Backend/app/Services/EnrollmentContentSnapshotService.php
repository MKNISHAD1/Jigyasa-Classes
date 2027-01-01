<?php

namespace App\Services;

use App\Models\Enrollment;
use App\Models\Lesson;
use App\Models\EnrollmentContentSnapshot;
use App\Models\EnrollmentContentSnapshotItem;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class EnrollmentContentSnapshotService
{
    /**
     * Create an immutable content baseline for one enrollment activation.
     *
     * Safe to call repeatedly for the same activation.
     */
    public function createForEnrollment(
        int $enrollmentId
    ): EnrollmentContentSnapshot {

        return DB::transaction(function () use ($enrollmentId) {

            // Lock enrollment to prevent concurrent duplicate snapshots.
            $enrollment = Enrollment::query()
                ->whereKey($enrollmentId)
                ->lockForUpdate()
                ->firstOrFail();

            if (
                $enrollment->status !== Enrollment::STATUS_ACTIVE
                || $enrollment->cancelled_at !== null
            ) {
                throw new RuntimeException(
                    'Cannot snapshot an inactive enrollment.'
                );
            }

            if (!$enrollment->enrolled_at) {
                throw new RuntimeException(
                    'Enrollment activation timestamp is missing.'
                );
            }

            // One snapshot per activation timestamp.
            $existingSnapshot = EnrollmentContentSnapshot::query()
                ->where('enrollment_id', $enrollment->id)
                ->where('activated_at', $enrollment->enrolled_at)
                ->first();

            if ($existingSnapshot) {
                return $existingSnapshot;
            }

            // Fetch all published lessons and their current materials.
            $lessons = Lesson::query()
                ->where('course_id', $enrollment->course_id)
                ->published()
                ->with('media')
                ->orderBy('order')
                ->get();

            $lessonCount = $lessons->count();

            $materialCount = 0;
            $totalLessonSeconds = 0;
            $durationComplete = true;

            foreach ($lessons as $lesson) {

                // Missing or zero duration makes lesson consumption
                // unsuitable for a reliable percentage calculation.
                if (
                    $lesson->duration === null
                    || $lesson->duration <= 0
                ) {
                    $durationComplete = false;
                } else {
                    $totalLessonSeconds += $lesson->duration;
                }

                $materialCount += $lesson->media->count();
            }

            // Create the snapshot header.
            $snapshot = EnrollmentContentSnapshot::create([
                'enrollment_id' => $enrollment->id,
                'activated_at' => $enrollment->enrolled_at,
                'lesson_count' => $lessonCount,
                'total_lesson_seconds' => $totalLessonSeconds,
                'material_count' => $materialCount,
                'duration_complete' => $durationComplete,
            ]);

            // Preserve each lesson and material independently.
            foreach ($lessons as $lesson) {

                EnrollmentContentSnapshotItem::create([
                    'snapshot_id' => $snapshot->id,
                    'content_type' =>
                        EnrollmentContentSnapshotItem::TYPE_LESSON,
                    'content_id' => $lesson->id,
                    'title' => $lesson->title,
                    'duration_seconds' => $lesson->duration,
                    'content_created_at' => $lesson->created_at,
                ]);

                foreach ($lesson->media as $material) {

                    EnrollmentContentSnapshotItem::create([
                        'snapshot_id' => $snapshot->id,
                        'content_type' =>
                            EnrollmentContentSnapshotItem::TYPE_MATERIAL,
                        'content_id' => $material->id,
                        'title' => $material->original_name
                            ?? basename($material->url),
                        'duration_seconds' => null,
                        'content_created_at' => $material->created_at,
                    ]);
                }
            }

            return $snapshot->load('items');
        });
    }
}