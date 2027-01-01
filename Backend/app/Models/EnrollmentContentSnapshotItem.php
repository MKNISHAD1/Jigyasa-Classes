<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EnrollmentContentSnapshotItem extends Model
{
    public const TYPE_LESSON = 'lesson';
    public const TYPE_MATERIAL = 'material';

    protected $fillable = [
        'snapshot_id',
        'content_type',
        'content_id',
        'title',
        'duration_seconds',
        'content_created_at',
    ];

    protected $casts = [
        'content_id' => 'integer',
        'duration_seconds' => 'integer',
        'content_created_at' => 'datetime',
    ];

    public function snapshot()
    {
        return $this->belongsTo(
            EnrollmentContentSnapshot::class,
            'snapshot_id'
        );
    }

    public function playbackSessions()
    {
        return $this->hasMany(LessonPlaybackSession::class, 'snapshot_item_id');
    }
}