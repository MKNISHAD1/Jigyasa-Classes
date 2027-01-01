<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lesson_playback_sessions', function (Blueprint $table) {
            $table->id();

            $table->foreignId('enrollment_id')
                ->constrained('enrollments')
                ->restrictOnDelete();

            $table->foreignId('snapshot_id')
                ->constrained('enrollment_content_snapshots')
                ->restrictOnDelete();

            $table->foreignId('snapshot_item_id')
                ->constrained('enrollment_content_snapshot_items')
                ->restrictOnDelete();

            // active, completed, expired, revoked
            $table->string('status', 20)->default('active');

            // Last known video position, in milliseconds.
            $table->unsignedBigInteger('last_position_ms')->nullable();

            // Last reported playback speed.
            $table->decimal('last_playback_rate', 3, 2)->default(1.00);

            // Server-side heartbeat timestamps.
            $table->timestamp('started_at')->useCurrent();
            $table->timestamp('last_heartbeat_at')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->timestamp('ended_at')->nullable();

            $table->timestamps();

            $table->index(
                ['enrollment_id', 'status', 'last_activity_at'],
                'playback_sessions_enrollment_status_activity_index'
            );

            $table->index(
                ['snapshot_item_id', 'status'],
                'playback_sessions_snapshot_item_status_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lesson_playback_sessions');
    }
};
