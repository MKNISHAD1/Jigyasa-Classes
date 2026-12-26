<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('webhook_events', function (Blueprint $table) {
            $table->id();

            // Razorpay's unique webhook event identifier.
            $table->string('gateway_event_id')->unique();

            // Example: payment.captured, payment.failed, refund.processed
            $table->string('event_type', 100);

            // Optional association with our local payment record.
            $table->foreignId('payment_record_id')
                ->nullable()
                ->constrained('payments')
                ->nullOnDelete();

            // Gateway identifiers help locate unmatched events too.
            $table->string('gateway_order_id')->nullable();
            $table->string('gateway_payment_id')->nullable();

            // Whether the incoming webhook signature was verified.
            $table->boolean('signature_verified')->default(false);

            // received, processing, processed, failed, ignored
            $table->string('processing_status', 20)->default('received');

            // Number of processing attempts.
            $table->unsignedSmallInteger('processing_attempts')->default(0);

            // Preserve the original request body for auditing.
            $table->longText('raw_body');

            // Parsed event payload for application processing.
            $table->json('payload');

            // Processing and diagnostic information.
            $table->text('last_error')->nullable();

            $table->timestamp('received_at')->useCurrent();
            $table->timestamp('processed_at')->nullable();
            $table->timestamp('failed_at')->nullable();

            $table->timestamps();

            $table->index(
                ['processing_status', 'created_at'],
                'webhook_events_status_created_index'
            );

            $table->index(
                ['gateway_order_id', 'event_type'],
                'webhook_events_order_type_index'
            );

            $table->index(
                ['gateway_payment_id', 'event_type'],
                'webhook_events_payment_type_index'
            );
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('webhook_events');
    }
};