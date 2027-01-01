<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LessonWatchedInterval extends Model
{
    protected $fillable = [
        'session_id',
        'start_ms',
        'end_ms',
    ];

    protected $casts = [
        'start_ms' => 'integer',
        'end_ms' => 'integer',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(
            LessonPlaybackSession::class,
            'session_id'
        );
    }
}