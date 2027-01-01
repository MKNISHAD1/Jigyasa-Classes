<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Enrollment extends Model
{
    public const STATUS_ACTIVE = 'active';
    public const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'user_id',
        'course_id',
        'source',
        'status',
        'enrolled_at',
        'cancelled_at',
    ];

    protected $casts = [
        'enrolled_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function course()
    {
        return $this->belongsTo(Course::class);
    }

    public function scopeActive($query)
    {
        return $query->where('status', self::STATUS_ACTIVE)
                     ->whereNull('cancelled_at');
    }

    public function payments()
    {
        return $this->hasMany(Payment::class);
    }

    public function latestPaidPayment()
    {
        return $this->hasOne(Payment::class)
            ->where('status', Payment::STATUS_PAID)
            ->latestOfMany('paid_at');
    }

    public function contentSnapshots()
    {
        return $this->hasMany(EnrollmentContentSnapshot::class);
    }

    public function latestContentSnapshot()
    {
        return $this->hasOne(EnrollmentContentSnapshot::class)
            ->latestOfMany('activated_at');
    }

    public function playbackSessions()
    {
        return $this->hasMany(LessonPlaybackSession::class);
    }
}