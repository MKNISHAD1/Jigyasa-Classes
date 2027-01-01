<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EnrollmentContentSnapshot extends Model
{
    protected $fillable = [
        'enrollment_id',
        'activated_at',
        'lesson_count',
        'total_lesson_seconds',
        'material_count',
        'duration_complete',
    ];

    protected $casts = [
        'activated_at' => 'datetime',
        'lesson_count' => 'integer',
        'total_lesson_seconds' => 'integer',
        'material_count' => 'integer',
        'duration_complete' => 'boolean',
    ];

    public function enrollment()
    {
        return $this->belongsTo(Enrollment::class);
    }

    public function items()
    {
        return $this->hasMany(
            EnrollmentContentSnapshotItem::class,
            'snapshot_id'
        );
    }

    public function playbackSessions()
    {
        return $this->hasMany(LessonPlaybackSession::class, 'snapshot_id');
    }
}