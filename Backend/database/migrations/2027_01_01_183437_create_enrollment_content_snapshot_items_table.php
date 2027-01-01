<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('enrollment_content_snapshot_items', function (Blueprint $table) {
            $table->id();

            $table->foreignId('snapshot_id')
                ->constrained('enrollment_content_snapshots')
                ->restrictOnDelete();

            // lesson or material
            $table->string('content_type', 20);

            // Historical ID only. Intentionally no FK to lessons or media.
            $table->unsignedBigInteger('content_id');

            $table->string('title')->nullable();

            // Used for lessons; null for materials.
            $table->unsignedInteger('duration_seconds')->nullable();

            $table->timestamp('content_created_at')->nullable();

            $table->timestamps();

            $table->unique(
                ['snapshot_id', 'content_type', 'content_id'],
                'enrollment_snapshot_content_unique'
            );

            $table->index(
                ['snapshot_id', 'content_type'],
                'enrollment_snapshot_type_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('enrollment_content_snapshot_items');
    }
};