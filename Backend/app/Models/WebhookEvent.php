<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WebhookEvent extends Model
{
    public const STATUS_RECEIVED = 'received';
    public const STATUS_PROCESSING = 'processing';
    public const STATUS_PROCESSED = 'processed';
    public const STATUS_FAILED = 'failed';
    public const STATUS_IGNORED = 'ignored';
    public const MAX_PROCESSING_ATTEMPTS = 5;

    protected $fillable = [
        'gateway_event_id',
        'event_type',
        'payment_record_id',
        'gateway_order_id',
        'gateway_payment_id',
        'signature_verified',
        'processing_status',
        'processing_attempts',
        'raw_body',
        'payload',
        'last_error',
        'received_at',
        'processed_at',
        'failed_at',
        'processing_started_at',
        
    ];

    protected $casts = [
        'signature_verified' => 'boolean',
        'processing_attempts' => 'integer',
        'payload' => 'array',
        'received_at' => 'datetime',
        'processed_at' => 'datetime',
        'failed_at' => 'datetime',
        'processing_started_at' => 'datetime',
    ];

    public function payment(): BelongsTo
    {
        return $this->belongsTo(
            Payment::class,
            'payment_record_id'
        );
    }

    public function scopeReceived($query)
    {
        return $query->where(
            'processing_status',
            self::STATUS_RECEIVED
        );
    }

    public function scopeFailed($query)
    {
        return $query->where(
            'processing_status',
            self::STATUS_FAILED
        );
    }

    public function scopeProcessed($query)
    {
        return $query->where(
            'processing_status',
            self::STATUS_PROCESSED
        );
    }
    
}