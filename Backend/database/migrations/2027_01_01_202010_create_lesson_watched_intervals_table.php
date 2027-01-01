<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lesson_watched_intervals', function (Blueprint $table) {
            $table->id();

            $table->foreignId('session_id')
                ->constrained('lesson_playback_sessions')
                ->restrictOnDelete();

            // Video timeline positions, in milliseconds.
            $table->unsignedBigInteger('start_ms');
            $table->unsignedBigInteger('end_ms');

            $table->timestamps();

            $table->index(
                ['session_id', 'start_ms', 'end_ms'],
                'watched_intervals_session_range_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lesson_watched_intervals');
    }
};
