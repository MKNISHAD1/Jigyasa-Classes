import React, {useCallback,useEffect,useRef,useState,} from "react";

import {useLocation,useNavigate,useParams,} from "react-router-dom";

import { apiUrl, token } from "../../Common/http";
import { PUBLIC_ROUTES } from "../../../constants/nevigation/routes";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {faShieldHalved,faCircleCheck,faClock,faTriangleExclamation, faHourglassHalf,} from "@fortawesome/free-solid-svg-icons";

const POLLING_INTERVAL = 2000;
const MAX_POLLING_TIME = 60000;
const SUCCESS_DELAY = 5000;

const PaidCoursePaymentVerification = () => {
    const { id, orderId } = useParams();

    const navigate = useNavigate();
    const location = useLocation();

    const course = location.state?.course || null;

    // Only an explicit failed Razorpay attempt enables going back.
    const attemptFailed = location.state?.attemptFailed === true;

    const [phase, setPhase] = useState("verifying");
    const [paymentData, setPaymentData] = useState(null);
    const [message, setMessage] = useState(
        "Please wait while we confirm your payment."
    );

    const [manualChecking, setManualChecking] = useState(false);
    const [redirectSeconds, setRedirectSeconds] = useState(5);

    const startTimeRef = useRef(Date.now());
    const timerRef = useRef(null);
    const completedRef = useRef(false);

    /*
    |--------------------------------------------------------------------------
    | Navigate To Step 3
    |--------------------------------------------------------------------------
    */

    const navigateToStep3 = useCallback((result) => {
        navigate(
            PUBLIC_ROUTES.PAID_CHECKOUT_3.replace(
                ":id",
                String(id)
            ),
            {
                replace: true,
                state: {
                    course,
                    payment: result.payment,
                    enrollment: result.enrollment,
                },
            }
        );
    }, [course, id, navigate]);

    /*
    |--------------------------------------------------------------------------
    | Payment Confirmed
    |--------------------------------------------------------------------------
    */

    const goToSuccess = useCallback((result) => {
        if (completedRef.current) return;

        completedRef.current = true;

        clearTimeout(timerRef.current);

        setPaymentData(result);
        setMessage(
            "Your payment and course enrollment have been confirmed."
        );

        setRedirectSeconds(5);
        setPhase("success");

    }, []);

    /*
    |--------------------------------------------------------------------------
    | Read Payment Status From Laravel
    |--------------------------------------------------------------------------
    */

    const readPaymentStatus = useCallback(async () => {
        const authToken = token();

        if (!authToken) {
            throw new Error(
                "Your login session has expired. Please log in again."
            );
        }

        const response = await fetch(
            `${apiUrl}payments/${encodeURIComponent(orderId)}/status`,
            {
                method: "GET",
                headers: {
                    Accept: "application/json",
                    Authorization: `Bearer ${authToken}`,
                },
            }
        );

        const result = await response.json();

        // Payment received but enrollment requires attention.
        if (response.status === 409) {
            return {
                type: "attention",
                result,
            };
        }

        if (!response.ok || !result.status) {
            throw new Error(
                result.message ||
                "Unable to retrieve payment status."
            );
        }

        if (
            result.payment_status === "paid" &&
            result.enrollment_status === "active"
        ) {
            goToSuccess(result);

            return {
                type: "success",
                result,
            };
        }

        return {
            type: "pending",
            result,
        };

    }, [orderId, goToSuccess]);

    /*
    |--------------------------------------------------------------------------
    | Automatic Polling - Every 2 Seconds, Maximum 60 Seconds
    |--------------------------------------------------------------------------
    */

    useEffect(() => {
        let cancelled = false;

        const poll = async () => {
            if (cancelled || completedRef.current) return;

            try {
                const result = await readPaymentStatus();

                if (
                    cancelled ||
                    result.type === "success"
                ) {
                    return;
                }

                if (result.type === "attention") {
                    setPaymentData(result.result);
                    setPhase("attention");

                    setMessage(
                        result.result.message ||
                        "Payment was received, but enrollment requires attention."
                    );

                    return;
                }

                setPaymentData(result.result);

                const elapsed = Date.now() - startTimeRef.current;

                if (elapsed >= MAX_POLLING_TIME) {
                    setPhase("pending");

                    setMessage(
                        "We haven't received final confirmation yet. You can manually check your payment status."
                    );

                    return;
                }

                setPhase("verifying");

                setMessage(
                    "Your payment is being processed. Please keep this page open."
                );

                timerRef.current = setTimeout(
                    poll,
                    Math.min(
                        POLLING_INTERVAL,
                        MAX_POLLING_TIME - elapsed
                    )
                );

            } catch (error) {
                if (cancelled) return;

                console.error(
                    "Payment status check:",
                    error
                );

                const elapsed = Date.now() - startTimeRef.current;

                if (elapsed >= MAX_POLLING_TIME) {
                    setPhase("pending");

                    setMessage(
                        "We couldn't receive final confirmation automatically. You can manually check your payment status."
                    );

                    return;
                }

                setPhase("verifying");

                setMessage(
                    "Waiting for payment confirmation. We will retry automatically."
                );

                timerRef.current = setTimeout(
                    poll,
                    Math.min(
                        POLLING_INTERVAL,
                        MAX_POLLING_TIME - elapsed
                    )
                );
            }
        };

        poll();

        return () => {
            cancelled = true;
            clearTimeout(timerRef.current);
        };

    }, [readPaymentStatus]);

    /*
    |--------------------------------------------------------------------------
    | Success Countdown - 5 Seconds
    |--------------------------------------------------------------------------
    */

    useEffect(() => {
        if (phase !== "success") return;

        const interval = setInterval(() => {
            setRedirectSeconds((previous) => {
                if (previous <= 1) {
                    clearInterval(interval);
                    navigateToStep3(paymentData);
                    return 0;
                }

                return previous - 1;
            });
        }, 1000);

        return () => clearInterval(interval);

    }, [phase, paymentData, navigateToStep3]);

    /*
    |--------------------------------------------------------------------------
    | Manual Payment Status Check
    |--------------------------------------------------------------------------
    */

    const handleManualCheck = async () => {
        if (manualChecking || completedRef.current) return;

        setManualChecking(true);

        try {
            const result = await readPaymentStatus();

            if (result.type === "pending") {
                setPaymentData(result.result);
                setPhase("pending");

                setMessage(
                    "Payment is still awaiting confirmation. Please check again after some time."
                );
            }

            if (result.type === "attention") {
                setPaymentData(result.result);
                setPhase("attention");

                setMessage(
                    result.result.message ||
                    "Payment was received, but enrollment needs attention."
                );
            }

        } catch (error) {
            console.error(
                "Manual payment status check:",
                error
            );

            setPhase("pending");

            setMessage(
                error.message ||
                "Unable to check payment status. Please try again."
            );

        } finally {
            setManualChecking(false);
        }
    };

    /*
    |--------------------------------------------------------------------------
    | Back To Payment
    |--------------------------------------------------------------------------
    */

    const handleBackToPayment = () => {
        if (!attemptFailed) return;

        navigate(
            PUBLIC_ROUTES.PAID_CHECKOUT_2.replace(
                ":id",
                String(id)
            ),
            {
                replace: true,
                state: {
                    course,
                    previousOrderId: orderId,
                },
            }
        );
    };

    /*
    |--------------------------------------------------------------------------
    | Cleanup
    |--------------------------------------------------------------------------
    */

    useEffect(() => {
        return () => {
            clearTimeout(timerRef.current);
        };
    }, []);

    const isSuccess = phase === "success";
    const isPending = phase === "pending";
    const isAttention = phase === "attention";

    return (
        <>
            <style>
                {`
                    @keyframes paymentSpin {
                        to {
                            transform: rotate(360deg);
                        }
                    }

                    @keyframes paymentPulse {
                        0%, 100% {
                            transform: scale(1);
                            opacity: 1;
                        }
                        50% {
                            transform: scale(1.08);
                            opacity: 0.75;
                        }
                    }

                    @keyframes paymentProgress {
                        0% {
                            transform: translateX(-100%);
                        }
                        100% {
                            transform: translateX(250%);
                        }
                    }

                    .payment-spin {
                        animation: paymentSpin 1s linear infinite;
                    }

                    .payment-pulse {
                        animation: paymentPulse 1.5s ease-in-out infinite;
                    }

                    .payment-progress-track {
                        height: 5px;
                        width: 100%;
                        overflow: hidden;
                        border-radius: 20px;
                        background: #eaf2ff;
                    }

                    .payment-progress-bar {
                        height: 100%;
                        width: 40%;
                        border-radius: 20px;
                        background: #075bea;
                        animation: paymentProgress 1.5s ease-in-out infinite;
                    }
                `}
            </style>

            <div
                className="container-fluid min-vh-100 d-flex align-items-center justify-content-center py-4"
                style={{
                    background: "#f4f8ff",
                }}
            >
                <div
                    className="w-100 text-center p-4 p-md-5 rounded-4 shadow-sm"
                    style={{
                        maxWidth: "620px",
                        background: "#ffffff",
                        border: "1px solid #dceaff",
                    }}
                >

                    {/* Back Button - Only After Failed Attempt */}

                    {attemptFailed && !isSuccess && (
                        <div className="text-start mb-4">
                            <button
                                type="button"
                                className="btn btn-outline-primary"
                                onClick={handleBackToPayment}
                                disabled={
                                    phase === "verifying" ||
                                    manualChecking
                                }
                            >
                                <i className="fas fa-arrow-left me-2"></i>
                                Back to Payment
                            </button>
                        </div>
                    )}

                    {/* Verification State */}

                    {phase === "verifying" && (
                        <>
                            <div
                                className="mx-auto mb-4 d-flex align-items-center justify-content-center rounded-circle"
                                style={{
                                    width: "100px",
                                    height: "100px",
                                    background: "#eaf2ff",
                                    color: "#075bea",
                                    fontSize: "43px",
                                }}
                            >
                                <FontAwesomeIcon
                                    icon={faHourglassHalf}
                                    className="payment-state-icon payment-verifying-icon"
                                />
                            </div>

                            <h3 className="fw-bold">
                                Verifying Your Payment
                            </h3>

                            <p className="text-muted mt-3">
                                {message}
                            </p>

                            <div className="payment-progress-track mt-4 mb-3">
                                <div className="payment-progress-bar"></div>
                            </div>

                            <p className="small text-muted mb-0">
                                Please don't close this page or make another payment.
                            </p>
                        </>
                    )}

                    {/* Success State */}

                    {isSuccess && (
                        <>
                            <div
                                className="mx-auto mb-4 d-flex align-items-center justify-content-center rounded-circle payment-pulse"
                                style={{
                                    width: "100px",
                                    height: "100px",
                                    background: "#e7f8ee",
                                    color: "#198754",
                                    fontSize: "43px",
                                }}
                            >
                                <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className="payment-state-icon payment-success-icon"
                                />
                            </div>

                            <h3 className="fw-bold text-success">
                                Payment Confirmed!
                            </h3>

                            <p className="text-muted mt-3">
                                Your payment has been received and your course enrollment is active.
                            </p>

                            <div
                                className="rounded-3 p-3 mt-4"
                                style={{
                                    background: "#eaf8ef",
                                }}
                            >
                                <h5 className="fw-bold text-success mb-1">
                                    Redirecting in {redirectSeconds}...
                                </h5>

                                <p className="small text-muted mb-0">
                                    Taking you to your enrollment confirmation.
                                </p>
                            </div>
                        </>
                    )}

                    {/* Pending State */}

                    {isPending && (
                        <>
                            <div
                                className="mx-auto mb-4 d-flex align-items-center justify-content-center rounded-circle"
                                style={{
                                    width: "100px",
                                    height: "100px",
                                    background: "#fff4df",
                                    color: "#c58b16",
                                    fontSize: "42px",
                                }}
                            >
                                <FontAwesomeIcon
                                    icon={faClock}
                                    className="payment-state-icon payment-pending-icon"
                                />
                            </div>

                            <h3 className="fw-bold">
                                Payment Confirmation Pending
                            </h3>

                            <p className="text-muted mt-3">
                                {message}
                            </p>

                            <button
                                type="button"
                                className="btn btn-primary px-4 mt-3"
                                onClick={handleManualCheck}
                                disabled={manualChecking}
                            >
                                {manualChecking ? (
                                    <>
                                        <span className="spinner-border spinner-border-sm me-2"></span>
                                        Checking...
                                    </>
                                ) : (
                                    <>
                                        <i className="fas fa-sync-alt me-2"></i>
                                        Check Payment Status
                                    </>
                                )}
                            </button>
                        </>
                    )}

                    {/* Attention State */}

                    {isAttention && (
                        <>
                            <div
                                className="mx-auto mb-4 d-flex align-items-center justify-content-center rounded-circle"
                                style={{
                                    width: "100px",
                                    height: "100px",
                                    background: "#fff3cd",
                                    color: "#856404",
                                    fontSize: "42px",
                                }}
                            >
                                <FontAwesomeIcon
                                    icon={faTriangleExclamation}
                                    className="payment-state-icon payment-attention-icon"
                                />
                            </div>

                            <h3 className="fw-bold">
                                Enrollment Needs Attention
                            </h3>

                            <p className="text-muted mt-3">
                                {message}
                            </p>

                            <p className="small text-muted">
                                Your payment has not been declared failed. Please contact support with your order ID.
                            </p>
                        </>
                    )}

                    {/* Payment Details */}

                    <hr className="my-4" />

                    <div className="text-start small text-muted">
                        <div className="mb-2">
                            <strong>Order ID:</strong> {orderId}
                        </div>

                        {paymentData?.payment?.transaction_id && (
                            <div className="mb-2">
                                <strong>Transaction ID:</strong>{" "}
                                {paymentData.payment.transaction_id}
                            </div>
                        )}

                        {course?.title && (
                            <div>
                                <strong>Course:</strong> {course.title}
                            </div>
                        )}
                    </div>

                </div>
            </div>
        </>
    );
};

export default PaidCoursePaymentVerification;