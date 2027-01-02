<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lesson_playback_sessions', function (Blueprint $table) {
            $table->string('last_playback_state', 20)
                ->default('idle')
                ->after('last_playback_rate');
        });
    }

    public function down(): void
    {
        Schema::table('lesson_playback_sessions', function (Blueprint $table) {
            $table->dropColumn('last_playback_state');
        });
    }
};