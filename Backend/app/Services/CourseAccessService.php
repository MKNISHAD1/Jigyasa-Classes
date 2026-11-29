<?php

namespace App\Services;

use App\Models\User;
use App\Models\Course;
use App\Models\Lesson;
use App\Models\Media;
use App\Models\Enrollment;

class CourseAccessService
{
    /**
     * Check whether the student has an active enrollment.
     *
     * Existing active enrollments remain valid even if
     * the course is unpublished or archived.
     */
    public function canAccessCourse(User $user, Course $course): bool
    {
        if ($course->trashed()) {
            return false;
        }

        return Enrollment::query()
            ->active()
            ->where('user_id', $user->id)
            ->where('course_id', $course->id)
            ->exists();
    }


    /**
     * Check whether a user can access a lesson.
     *
     * Access is granted when:
     * 1. An authenticated student has an active enrollment, OR
     * 2. The lesson is a published free-preview lesson
     *    in a published, non-archived course.
     *
     * Guests can only access public free previews.
     */
    
    public function canAccessLesson(?User $user, Lesson $lesson): bool
    {
        if ($lesson->trashed()) {
            return false;
        }

        $isLessonPublished =
            $lesson->status === 'published'
            && (
                $lesson->published_at === null
                || $lesson->published_at->lte(now())
            );

        if (!$isLessonPublished) {
            return false;
        }

        $course = $lesson->course;

        if (!$course || $course->trashed()) {
            return false;
        }

        // Authenticated students with active enrollment
        // retain access even if the course is unpublished or archived.
        if ($user && $this->canAccessCourse($user, $course)) {
            return true;
        }

        // Guests and non-enrolled students can only access
        // published free previews of published, non-archived courses.
        return (bool) $lesson->is_free_preview
            && $course->status === 'published'
            && !$course->is_archived;
    }


    /**
    * Check permission to watch a lesson video.
    */
    public function canWatchLesson(?User $user, Lesson $lesson): bool
    {
        return $this->canAccessLesson($user, $lesson);
    }

    /**
     * Check permission to download for lesson material.
     */
    public function canAccessLessonMaterials(
        ?User $user,
        Lesson $lesson
    ): bool {
        if (!$user || $lesson->trashed()) {
            return false;
        }

        $isPublished = $lesson->status === 'published'
            && (
                $lesson->published_at === null ||
                $lesson->published_at->lte(now())
            );

        if (!$isPublished) {
            return false;
        }

        $course = $lesson->course;

        if (!$course || $course->trashed()) {
            return false;
        }

        return $this->canAccessCourse($user, $course);
    }


    /**
     * Check permission to download a specific lesson material.
     */
    public function canDownloadMaterial(
        ?User $user,
        Lesson $lesson,
        Media $media
    ): bool {
        if (!$this->canAccessLessonMaterials($user, $lesson)) {
            return false;
        }

        return $lesson->media()
            ->whereKey($media->getKey())
            ->exists();
    }


    /**
     * Check whether a student is eligible to enroll.
     *
     * This checks enrollment eligibility only.
     * It does NOT confirm payment.
     */
    public function canEnroll(User $user, Course $course): bool
    {
        if ($course->trashed()) {
            return false;
        }

        if (
            $course->status !== 'published'
            || $course->is_archived
        ) {
            return false;
        }

        // Do not allow duplicate active enrollment.
        return !Enrollment::query()
            ->active()
            ->where('user_id', $user->id)
            ->where('course_id', $course->id)
            ->exists();
    }
}