<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LessonPlaybackSession extends Model
{
    public const STATUS_ACTIVE = 'active';
    public const STATUS_COMPLETED = 'completed';
    public const STATUS_EXPIRED = 'expired';
    public const STATUS_REVOKED = 'revoked';

    protected $fillable = [
        'enrollment_id',
        'snapshot_id',
        'snapshot_item_id',
        'status',
        'last_position_ms',
        'last_playback_rate',
        'started_at',
        'last_heartbeat_at',
        'last_activity_at',
        'ended_at',
        'last_client_sequence',
        'last_playback_state',
    ];

    protected $casts = [
        'last_position_ms' => 'integer',
        'last_playback_rate' => 'decimal:2',
        'started_at' => 'datetime',
        'last_heartbeat_at' => 'datetime',
        'last_activity_at' => 'datetime',
        'ended_at' => 'datetime',
        'last_client_sequence' => 'integer',
        'last_playback_state' => 'string',
    ];

    public function enrollment(): BelongsTo
    {
        return $this->belongsTo(Enrollment::class);
    }

    public function snapshot(): BelongsTo
    {
        return $this->belongsTo(EnrollmentContentSnapshot::class);
    }

    public function snapshotItem(): BelongsTo
    {
        return $this->belongsTo(
            EnrollmentContentSnapshotItem::class,
            'snapshot_item_id'
        );
    }

    public function watchedIntervals(): HasMany
    {
        return $this->hasMany(
            LessonWatchedInterval::class,
            'session_id'
        );
    }
}