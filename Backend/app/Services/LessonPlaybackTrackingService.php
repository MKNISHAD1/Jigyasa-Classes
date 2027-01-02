<?php

namespace App\Services;

use App\Models\User;
use App\Models\Enrollment;
use App\Models\EnrollmentContentSnapshot;
use App\Models\EnrollmentContentSnapshotItem;
use App\Models\LessonPlaybackSession;
use App\Models\LessonWatchedInterval;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class LessonPlaybackTrackingService
{
    private const SESSION_IDLE_TIMEOUT_SECONDS = 120;

    private const MAX_HEARTBEAT_GAP_SECONDS = 15;

    private const MIN_PLAYBACK_RATE = 0.50;

    private const MAX_PLAYBACK_RATE = 2.00;

    private const PLAYBACK_STATES = [
        'idle',
        'playing',
        'paused',
        'seeking',
        'buffering',
        'ended',
    ];

    /**
     * Start a playback session for a lesson belonging
     * to the student's active enrollment snapshot.
     */
    public function startSession(
        User $user,
        int $courseId,
        int $lessonId
    ): LessonPlaybackSession {

        return DB::transaction(function () use (
            $user,
            $courseId,
            $lessonId
        ) {

            $enrollment = Enrollment::query()
                ->where('user_id', $user->id)
                ->where('course_id', $courseId)
                ->active()
                ->lockForUpdate()
                ->first();

            if (!$enrollment || !$enrollment->enrolled_at) {
                throw new AuthorizationException(
                    'Active course enrollment is required.'
                );
            }

            // Find the exact snapshot for this activation.
            $snapshot = EnrollmentContentSnapshot::query()
                ->where('enrollment_id', $enrollment->id)
                ->where('activated_at', $enrollment->enrolled_at)
                ->first();

            if (!$snapshot) {
                throw new AuthorizationException(
                    'A valid enrollment content snapshot is required.'
                );
            }

            // Only lesson items can have playback sessions.
            $snapshotItem = EnrollmentContentSnapshotItem::query()
                ->where('snapshot_id', $snapshot->id)
                ->where('content_type',
                    EnrollmentContentSnapshotItem::TYPE_LESSON
                )
                ->where('content_id', $lessonId)
                ->first();

            if (
                !$snapshotItem
                || !$snapshotItem->duration_seconds
                || $snapshotItem->duration_seconds <= 0
            ) {
                throw new AuthorizationException(
                    'This lesson is not available in the enrollment snapshot.'
                );
            }

            $now = now();

            return LessonPlaybackSession::create([
                'enrollment_id' => $enrollment->id,
                'snapshot_id' => $snapshot->id,
                'snapshot_item_id' => $snapshotItem->id,

                'status' => LessonPlaybackSession::STATUS_ACTIVE,

                'last_position_ms' => null,
                'last_playback_rate' => 1.00,
                'last_client_sequence' => 0,
                'last_playback_state' => 'idle',

                'started_at' => $now,
                'last_heartbeat_at' => null,
                'last_activity_at' => $now,
                'ended_at' => null,
            ]);
        });
    }

    /**
     * Process one client heartbeat.
     *
     * The client reports observations only.
     * The backend decides whether a timeline interval
     * is eligible to be recorded.
     */
    public function heartbeat(
        User $user,
        int $sessionId,
        array $payload
    ): array {

        $validated = Validator::make($payload, [
            'sequence' => [
                'required',
                'integer',
                'min:1',
                'max:9007199254740991',
            ],

            'position_ms' => [
                'required',
                'integer',
                'min:0',
            ],

            'playback_rate' => [
                'required',
                'numeric',
                'between:' . self::MIN_PLAYBACK_RATE . ',' .
                    self::MAX_PLAYBACK_RATE,
            ],

            'state' => [
                'required',
                'string',
                Rule::in(self::PLAYBACK_STATES),
            ],
        ])->validate();

        return DB::transaction(function () use (
            $user,
            $sessionId,
            $validated
        ) {

            // Read the enrollment ID first so that every operation
            // locks enrollment before session. This keeps lock order
            // consistent with refund/revocation operations.
            $initialSession = LessonPlaybackSession::query()
                ->findOrFail($sessionId);

            $enrollment = Enrollment::query()
                ->whereKey($initialSession->enrollment_id)
                ->lockForUpdate()
                ->firstOrFail();

            $session = LessonPlaybackSession::query()
                ->whereKey($sessionId)
                ->lockForUpdate()
                ->firstOrFail();

            if ($session->enrollment_id !== $enrollment->id) {
                throw new AuthorizationException();
            }

            if ($enrollment->user_id !== $user->id) {
                throw new AuthorizationException();
            }

            if (
                $enrollment->status !== Enrollment::STATUS_ACTIVE
                || $enrollment->cancelled_at !== null
            ) {
                if ($session->status === LessonPlaybackSession::STATUS_ACTIVE) {
                    $session->update([
                        'status' => LessonPlaybackSession::STATUS_REVOKED,
                        'ended_at' => now(),
                    ]);
                }

                return [
                    'accepted' => false,
                    'reason' => 'enrollment_inactive',
                    'session' => $session->fresh(),
                ];
            }

            if ($session->status !== LessonPlaybackSession::STATUS_ACTIVE) {
                return [
                    'accepted' => false,
                    'reason' => 'session_not_active',
                    'session' => $session,
                ];
            }

            // A stale session must not resume and accumulate
            // a large interval after a long disconnection.
            if (
                !$session->last_activity_at
                || $session->last_activity_at->lt(
                    now()->subSeconds(self::SESSION_IDLE_TIMEOUT_SECONDS)
                )
            ) {
                $session->update([
                    'status' => LessonPlaybackSession::STATUS_EXPIRED,
                    'ended_at' => now(),
                ]);

                return [
                    'accepted' => false,
                    'reason' => 'session_expired',
                    'session' => $session->fresh(),
                ];
            }

            $sequence = (int) $validated['sequence'];

            // Duplicate or out-of-order heartbeats cannot
            // update activity or create intervals.
            if ($sequence <= $session->last_client_sequence) {
                return [
                    'accepted' => false,
                    'reason' => 'stale_sequence',
                    'session' => $session,
                ];
            }

            $positionMs = (int) $validated['position_ms'];

            $playbackRate = (float) $validated['playback_rate'];

            $state = $validated['state'];
            
            $snapshot = EnrollmentContentSnapshot::query()
                ->whereKey($session->snapshot_id)
                ->where('enrollment_id', $enrollment->id)
                ->first();

            if (!$snapshot) {
                throw new AuthorizationException(
                    'Invalid enrollment snapshot.'
                );
            }

            $snapshotItem = EnrollmentContentSnapshotItem::query()
                ->whereKey($session->snapshot_item_id)
                ->where('snapshot_id', $snapshot->id)
                ->where(
                    'content_type',
                    EnrollmentContentSnapshotItem::TYPE_LESSON
                )
                ->first();

            if (
                !$snapshotItem
                || !$snapshotItem->duration_seconds
                || $snapshotItem->duration_seconds <= 0
            ) {
                throw new AuthorizationException(
                    'Invalid lesson snapshot item.'
                );
            }

            $durationMs = (int) $snapshotItem->duration_seconds * 1000;

            if ($positionMs > $durationMs) {
                throw ValidationException::withMessages([
                    'position_ms' => [
                        'Playback position exceeds the snapshot lesson duration.',
                    ],
                ]);
            }

            $now = now();

            $previousPosition = $session->last_position_ms;

            $previousState = $session->last_playback_state;

            $previousRate = (float) $session->last_playback_rate;

            $previousHeartbeat = $session->last_heartbeat_at;

            $intervalEligible = false;

            $startMs = null;
            $endMs = null;

            /*
             * Credit only when:
             *
             * 1. Previous heartbeat reported playing.
             * 2. Current heartbeat reports playing.
             * 3. Position moved forward.
             * 4. Heartbeat gap is within the allowed window.
             * 5. Position movement is plausible for elapsed
             *    server time and playback speed.
             */

            if (
                $previousState === 'playing'
                && $state === 'playing'
                && $previousPosition !== null
                && $previousHeartbeat !== null
                && $positionMs > $previousPosition
            ) {

                $elapsedMs = $previousHeartbeat->diffInMilliseconds($now);

                if (
                    $elapsedMs > 0
                    && $elapsedMs <=
                        self::MAX_HEARTBEAT_GAP_SECONDS * 1000
                ) {

                    // Use the slower of the two reported rates
                    // to avoid over-crediting speed changes.
                    $effectiveRate = min(
                        $previousRate,
                        $playbackRate
                    );

                    // Small tolerance for browser scheduling,
                    // network latency and media timing differences.
                    $maximumExpectedMovement =
                        ($elapsedMs * $effectiveRate * 1.25) + 1000;

                    $actualMovement =
                        $positionMs - $previousPosition;

                    if ($actualMovement <= $maximumExpectedMovement) {
                        $intervalEligible = true;

                        $startMs = $previousPosition;
                        $endMs = $positionMs;
                    }
                }
            }

            // Record only the observed forward timeline range.
            if ($intervalEligible && $endMs > $startMs) {

                LessonWatchedInterval::create([
                    'session_id' => $session->id,
                    'start_ms' => $startMs,
                    'end_ms' => $endMs,
                ]);
            }

            // Every accepted heartbeat becomes the next baseline.
            $session->update([
                'last_position_ms' => $positionMs,
                'last_playback_rate' => $playbackRate,
                'last_playback_state' => $state,

                'last_client_sequence' => $sequence,

                'last_heartbeat_at' => $now,
                'last_activity_at' => $now,
            ]);

            return [
                'accepted' => true,
                'interval_recorded' => $intervalEligible && $endMs > $startMs,
                'session' => $session->fresh(),
            ];
        });
    }

    /**
     * Finish a playback session.
     */
    public function finishSession(
        User $user,
        int $sessionId
    ): LessonPlaybackSession {

        return DB::transaction(function () use (
            $user,
            $sessionId
        ) {

            $initialSession = LessonPlaybackSession::query()
                ->findOrFail($sessionId);

            $enrollment = Enrollment::query()
                ->whereKey($initialSession->enrollment_id)
                ->lockForUpdate()
                ->firstOrFail();

            $session = LessonPlaybackSession::query()
                ->whereKey($sessionId)
                ->lockForUpdate()
                ->firstOrFail();

            if (
                $session->enrollment_id !== $enrollment->id
                || $enrollment->user_id !== $user->id
            ) {
                throw new AuthorizationException();
            }

            // Finishing an already closed session is idempotent.
            if ($session->status !== LessonPlaybackSession::STATUS_ACTIVE) {
                return $session;
            }

            $now = now();

            // A session inactive for too long must expire,
            // even if the client eventually calls the finish endpoint.
            if (
                !$session->last_activity_at
                || $session->last_activity_at->lt(
                    $now->copy()->subSeconds(self::SESSION_IDLE_TIMEOUT_SECONDS)
                )
            ) {
                $session->update([
                    'status' => LessonPlaybackSession::STATUS_EXPIRED,
                    'ended_at' => $now,
                ]);

                return $session->fresh();
            }

            if (
                $enrollment->status !== Enrollment::STATUS_ACTIVE
                || $enrollment->cancelled_at !== null
            ) {
                $session->update([
                    'status' => LessonPlaybackSession::STATUS_REVOKED,
                    'ended_at' => $now,
                ]);

                return $session->fresh();
            }

            $session->update([
                'status' => LessonPlaybackSession::STATUS_COMPLETED,
                'last_playback_state' => 'ended',
                'last_activity_at' => $now,
                'ended_at' => $now,
            ]);

            return $session->fresh();
        });
    }

    /**
     * Expire sessions that have been inactive for too long.
     *
     * This can later be called by Laravel Scheduler.
     */
    public function expireStaleSessions(): int
    {
        return LessonPlaybackSession::query()
            ->where('status', LessonPlaybackSession::STATUS_ACTIVE)
            ->whereNotNull('last_activity_at')
            ->where(
                'last_activity_at',
                '<',
                now()->subSeconds(self::SESSION_IDLE_TIMEOUT_SECONDS)
            )
            ->update([
                'status' => LessonPlaybackSession::STATUS_EXPIRED,
                'ended_at' => now(),
                'updated_at' => now(),
            ]);
    }
}