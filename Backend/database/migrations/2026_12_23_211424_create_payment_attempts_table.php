<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_attempts', function (Blueprint $table) {
            $table->id();

            // Link every attempt to its original payment order.
            $table->foreignId('payment_id')
                ->constrained('payments')
                ->restrictOnDelete();

            // Razorpay transaction identifier.
            // Multiple attempts can belong to one payment order.
            $table->string('gateway_payment_id')
                ->nullable()
                ->unique();

            // Amount and currency actually associated with this attempt.
            // Amount is stored in paise.
            $table->unsignedBigInteger('amount');
            $table->char('currency', 3)->default('INR');

            // pending, authorized, captured, failed, refunded
            $table->string('status', 20)->default('pending');

            // Gateway payment details.
            $table->string('payment_method', 30)->nullable();

            // Failure information, when provided by Razorpay.
            $table->string('error_code')->nullable();
            $table->string('error_description')->nullable();
            $table->string('error_source')->nullable();
            $table->string('error_reason')->nullable();

            // Gateway response for this individual attempt.
            $table->json('gateway_response')->nullable();

            // Payment lifecycle timestamps.
            $table->timestamp('authorized_at')->nullable();
            $table->timestamp('captured_at')->nullable();
            $table->timestamp('failed_at')->nullable();

            $table->timestamps();

            $table->index(
                ['payment_id', 'status'],
                'payment_attempts_payment_status_index'
            );

            $table->index(
                ['status', 'created_at'],
                'payment_attempts_status_created_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_attempts');
    }
};