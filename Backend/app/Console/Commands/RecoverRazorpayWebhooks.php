<?php

namespace App\Console\Commands;

use App\Jobs\ProcessRazorpayWebhookRecovery;
use App\Models\WebhookEvent;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class RecoverRazorpayWebhooks extends Command
{
    protected $signature = 'razorpay:webhooks:recover
                            {--stale-minutes=5 : Minimum age of a processing event before recovery}
                            {--batch=100 : Maximum events to inspect per run}';

    protected $description = 'Recover stale Razorpay webhook events';

    public function handle(): int
    {
        $staleMinutes = max(1, (int) $this->option('stale-minutes'));
        $maxAttempts = WebhookEvent::MAX_PROCESSING_ATTEMPTS;
        $batch = max(1, (int) $this->option('batch'));
        $cutoff = now()->subMinutes($staleMinutes);

        // Get candidate IDs. Each event will be rechecked under a row lock.
        $eventIds = WebhookEvent::query()
            ->where(
                'processing_status',
                WebhookEvent::STATUS_PROCESSING
            )
            ->whereNotNull('processing_started_at')
            ->where('processing_started_at', '<=', $cutoff)
            ->orderBy('processing_started_at')
            ->limit($batch)
            ->pluck('id');

        if ($eventIds->isEmpty()) {
            $this->info('No stale Razorpay webhook events found.');

            return self::SUCCESS;
        }

        $recovered = 0;
        $exhausted = 0;

        foreach ($eventIds as $eventId) {
            // Reserve the next attempt in its own committed transaction.
            $processingAttempt = DB::transaction(function () use (
                $eventId,
                $cutoff,
                $maxAttempts
            ) {
                $event = WebhookEvent::query()
                    ->whereKey($eventId)
                    ->where(
                        'processing_status',
                        WebhookEvent::STATUS_PROCESSING
                    )
                    ->whereNotNull('processing_started_at')
                    ->where('processing_started_at', '<=', $cutoff)
                    ->lockForUpdate()
                    ->first();

                // Another process may already have recovered this event.
                if (!$event) {
                    return null;
                }

                // Stop automatic recovery after the configured limit.
                if ($event->processing_attempts >= $maxAttempts) {
                    $event->update([
                        'processing_status' => WebhookEvent::STATUS_FAILED,
                        'processing_started_at' => null,
                        'failed_at' => now(),
                        'last_error' => 'Maximum automatic webhook recovery attempts reached.',
                    ]);

                    return -1;
                }

                $nextAttempt = $event->processing_attempts + 1;

                $event->update([
                    'processing_attempts' => $nextAttempt,
                    'processing_started_at' => now(),
                    'processed_at' => null,
                    'failed_at' => null,
                    'last_error' => null,
                ]);

                return $nextAttempt;
            });

            if ($processingAttempt === null) {
                continue;
            }

            if ($processingAttempt === -1) {
                $exhausted++;

                Log::critical(
                    'Razorpay webhook reached maximum recovery attempts.',
                    [
                        'webhook_event_id' => $eventId,
                        'max_attempts' => $maxAttempts,
                    ]
                );

                $this->warn(
                    "Webhook event #{$eventId} exhausted its recovery attempts."
                );

                continue;
            }

            // The reservation has committed before dispatch.
            ProcessRazorpayWebhookRecovery::dispatch(
                (int) $eventId,
                $processingAttempt
            );

            $recovered++;

            Log::info('Stale Razorpay webhook recovery job dispatched.', [
                'webhook_event_id' => $eventId,
                'processing_attempt' => $processingAttempt,
            ]);

            $this->info(
                "Dispatched webhook event #{$eventId}, attempt {$processingAttempt}."
            );
        }

        $this->info(
            "Recovery complete. Dispatched: {$recovered}; exhausted: {$exhausted}."
        );

        return self::SUCCESS;
    }
}