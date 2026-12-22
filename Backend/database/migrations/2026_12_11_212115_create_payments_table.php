    <?php

    use Illuminate\Database\Migrations\Migration;
    use Illuminate\Database\Schema\Blueprint;
    use Illuminate\Support\Facades\Schema;

    return new class extends Migration
    {
        public function up(): void
        {
            Schema::create('payments', function (Blueprint $table) {
                $table->id();

                // Ownership
                $table->foreignId('user_id')
                    ->constrained('users')
                    ->restrictOnDelete();

                $table->foreignId('course_id')
                    ->constrained('courses')
                    ->restrictOnDelete();

                $table->foreignId('enrollment_id')
                    ->nullable()
                    ->constrained('enrollments')
                    ->nullOnDelete();

                // Payment gateway
                $table->string('gateway', 30)->default('razorpay');

                $table->string('gateway_order_id')->unique();

                $table->string('gateway_payment_id')
                    ->nullable()
                    ->unique();

                // Amount stored in paise
                $table->unsignedBigInteger('amount');

                $table->char('currency', 3)->default('INR');

                // Filled only after verified payment
                $table->string('payment_method', 30)->nullable();

                // pending, paid, failed, refunded
                $table->string('status', 20)->default('pending');

                $table->timestamp('paid_at')->nullable();

                // Necessary gateway metadata
                $table->json('gateway_response')->nullable();

                $table->timestamps();

                $table->index(
                    ['user_id', 'course_id', 'status'],
                    'payments_user_course_status_index'
                );
            });
        }

        public function down(): void
        {
            Schema::dropIfExists('payments');
        }
    };