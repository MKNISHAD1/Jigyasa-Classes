<?php

namespace App\Services;

use Razorpay\Api\Api;
use RuntimeException;

class RazorpayService
{
    protected Api $api;

    public function __construct()
    {
        $keyId = config('services.razorpay.key_id');
        $keySecret = config('services.razorpay.key_secret');

        if (!$keyId || !$keySecret) {
            throw new RuntimeException(
                'Razorpay API credentials are not configured.'
            );
        }

        $this->api = new Api($keyId, $keySecret);
    }

    /**
     * Create a Razorpay order.
     */
    public function createOrder(
        int $amount,
        string $receipt,
        array $notes = []
    ) {
        return $this->api->order->create([
            'receipt' => $receipt,
            'amount' => $amount,
            'currency' => 'INR',
            'notes' => $notes,
        ]);
    }

    /**
     * Fetch a payment directly from Razorpay.
    */
    public function fetchPayment(string $paymentId)
    {
        return $this->api->payment->fetch($paymentId);
    }

    /**
     * Verify Razorpay Checkout payment signature.
     */
    public function verifyPaymentSignature(
        string $orderId,
        string $paymentId,
        string $signature
    ): void {
        $this->api->utility->verifyPaymentSignature([
            'razorpay_order_id' => $orderId,
            'razorpay_payment_id' => $paymentId,
            'razorpay_signature' => $signature,
        ]);
    }
    
}