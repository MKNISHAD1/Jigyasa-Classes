<?php

namespace App\Models;

use App\Models\CourseModule;
use App\Traits\HasTranslations;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class Course extends Model
{
    use HasFactory, SoftDeletes, HasTranslations;

    protected $fillable = [
        'title',
        'description',
        'category_id',
        'subcategory_id',
        'price',
        'teacher_id',
        'created_by',
        'deleted_by',
        'status',
        'published_at',
        'thumbnail_id',
        'is_featured',
        'is_archived',
        'language',
        'difficulty_level',
        'course_formate',
        'highlights',
        'rating',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'is_featured' => 'boolean',
        'is_archived' => 'boolean',
        'published_at' => 'datetime',
        'highlights' => 'array',
        'rating' => 'decimal:2',
    ];

    /* ---------------- Relations ---------------- */

    public function translations()
    {
        return $this->hasMany(CourseTranslation::class);
    }

    public function teacher()
    {
        return $this->belongsTo(User::class, 'teacher_id');
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function modules()
    {
        return $this->hasMany(CourseModule::class)
            ->orderBy('order');
    }

    public function lessons()
    {
        return $this->hasMany(Lesson::class)
            ->orderBy('order');
    }

    public function category()
    {
        return $this->belongsTo(Category::class);
    }

    public function subcategory()
    {
        return $this->belongsTo(Subcategory::class);
    }

    public function enrollments()
    {
        return $this->hasMany(Enrollment::class);
    }

    // Centralized media polymorphism
    public function media()
    {
        return $this->morphMany(Media::class, 'owner');
    }

    // One thumbnail per course
    public function thumbnail()
    {
        return $this->morphOne(Media::class, 'owner')
            ->where('type', 'course_thumbnail');
    }

    public function deletedBy()
    {
        return $this->belongsTo(User::class, 'deleted_by');
    }

    /* ---------------- Accessors ---------------- */

    public function getThumbnailUrlAttribute()
    {
        if ($this->thumbnail) {
            return asset('storage/' . $this->thumbnail->url);
        }

        return asset(
            'storage/uploads/courses/default/placeholder.jpg'
        );
    }

    /* ---------------- Scopes ---------------- */

    public function scopePublished($query)
    {
        return $query->where('status', 'published');
    }

    /* ---------------- Model Events ---------------- */

    protected static function booted()
    {
        parent::booted();

        /*
         * Restore related records when a course is restored.
         */
        static::restored(function ($course) {

            $course->translations()
                ->withTrashed()
                ->restore();

            $thumbnail = $course->thumbnail()
                ->withTrashed()
                ->first();

            if ($thumbnail) {
                $thumbnail->restore();
            }

            foreach (
                $course->lessons()
                    ->withTrashed()
                    ->get() as $lesson
            ) {
                $lesson->restore();
            }
        });

        /*
         * Soft Delete / Force Delete protection.
         */
        static::deleting(function ($course) {

            /*
             * FORCE DELETE
             *
             * Never permanently delete a course
             * that has enrollment history.
             */
            if ($course->isForceDeleting()) {

                if ($course->enrollments()->exists()) {
                    throw new RuntimeException(
                        'This course cannot be permanently deleted because enrollment records exist. Preserve the course or resolve its records first.'
                    );
                }

                // Allow force deletion to continue.
                return;
            }

            /*
             * SOFT DELETE
             *
             * Preserve the existing course lifecycle.
             */
            $course->translations()->delete();

            foreach ($course->lessons as $lesson) {
                $lesson->delete();
            }

            if ($course->thumbnail) {
                $course->thumbnail->delete();
            }
        });

        /*
         * FORCE DELETE RELATED CONTENT
         *
         * Executed only after the deleting event
         * has passed enrollment protection.
         */
        static::forceDeleted(function ($course) {

            // Permanently delete translations.
            $course->translations()
                ->withTrashed()
                ->forceDelete();

            // Permanently delete thumbnail.
            $thumbnail = $course->thumbnail()
                ->withTrashed()
                ->first();

            if ($thumbnail) {
                $thumbnail->forceDelete();
            }

            // Permanently delete lessons and trigger
            // their own Bunny CDN cleanup lifecycle.
            foreach (
                $course->lessons()
                    ->withTrashed()
                    ->get() as $lesson
            ) {
                $lesson->forceDelete();
            }
        });
    }
}