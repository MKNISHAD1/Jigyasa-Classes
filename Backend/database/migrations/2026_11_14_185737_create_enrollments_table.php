<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('enrollments', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id')
                ->constrained('users')
                ->restrictOnDelete();

            $table->foreignId('course_id')
                ->constrained('courses')
                ->restrictOnDelete();

            $table->string('source', 20);
            $table->string('status', 20)->default('active');

            $table->timestamp('enrolled_at')->useCurrent();
            $table->timestamp('cancelled_at')->nullable();

            $table->timestamps();

            // One enrollment record per student per course
            $table->unique(
                ['user_id', 'course_id'],
                'enrollments_user_course_unique'
            );

            // Useful for course enrollment and student-count queries
            $table->index(
                ['course_id', 'status'],
                'enrollments_course_status_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('enrollments');
    }
};