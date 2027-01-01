<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('enrollment_content_snapshots', function (Blueprint $table) {
            $table->id();

            $table->foreignId('enrollment_id')
                ->constrained('enrollments')
                ->restrictOnDelete();

            $table->timestamp('activated_at');

            $table->unsignedInteger('lesson_count')->default(0);

            $table->unsignedBigInteger('total_lesson_seconds')
                ->default(0);

            $table->unsignedInteger('material_count')->default(0);

            // False when one or more lessons have invalid/missing duration.
            $table->boolean('duration_complete')->default(true);

            $table->timestamps();

            $table->unique(
                ['enrollment_id', 'activated_at'],
                'enrollment_snapshots_enrollment_activation_unique'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('enrollment_content_snapshots');
    }
};