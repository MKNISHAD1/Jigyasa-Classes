
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { loadRazorpay } from "../../../utilities/loadRazorpay";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {faAngleRight,faArrowLeft,faBookOpen,faCheck,faCircleCheck,faGraduationCap,faClipboardList,faShieldHalved,faBook,faCreditCard,faLock,faLayerGroup,faCirclePlay,faSignal,faFileCircleCheck,faFileCircleXmark,faDiagramProject} from "@fortawesome/free-solid-svg-icons";

import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";

import { apiUrl, token } from "../../Common/http";
import { PUBLIC_ROUTES } from "../../../constants/nevigation/routes";


const PaidCourseEnrollStep2 = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { i18n } = useTranslation();

    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [razorpayLoaded, setRazorpayLoaded] = useState(false);
    const [paymentConfirmation, setPaymentConfirmation] = useState(null);
    const [activeOrderId, setActiveOrderId] = useState(null);
    const [openingCheckout, setOpeningCheckout] = useState(false);
    const [checkingEnrollment, setCheckingEnrollment] = useState(true);

    // Tracks whether Razorpay actually reported a failed payment attempt.
    const paymentAttemptFailedRef = useRef(false);

    /*
    |--------------------------------------------------------------------------
    | Language helper
    |--------------------------------------------------------------------------
    */

    const getLocalizedValue = (value) => {
        if (!value) return "";

        if (typeof value === "string") return value;

        return (
            value?.[i18n.language] ||
            value?.en ||
            Object.values(value)[0] ||
            ""
        );
    };

    /*
    |--------------------------------------------------------------------------
    | Load Razorpay Checkout Script
    |--------------------------------------------------------------------------
    */

    useEffect(() => {
        let mounted = true;

        const initializeRazorpay = async () => {
            try {
                const loaded = await loadRazorpay();

                if (mounted) {
                    setRazorpayLoaded(loaded);

                    if (!loaded) {
                        toast.error(
                            "Unable to load Razorpay Checkout."
                        );
                    }
                }
            } catch (error) {
                console.error("Razorpay script error:", error);

                if (mounted) {
                    setRazorpayLoaded(false);
                }
            }
        };

        initializeRazorpay();

        return () => {
            mounted = false;
        };
    }, []);

    /*
    |--------------------------------------------------------------------------
    | Fetch Course
    |--------------------------------------------------------------------------
    */

    const fetchCourse = async () => {
        try {
            setLoading(true);

            const res = await fetch(
                `${apiUrl}Course-View/${id}`,
                {
                    headers: {
                        Accept: "application/json",
                    },
                }
            );

            const result = await res.json();

            if (!res.ok || !result.status || !result.course) {
                throw new Error(
                    result.message || "Failed to load course."
                );
            }

            setCourse(result.course);

        } catch (error) {
            console.error("Paid checkout error:", error);

            toast.error(
                error.message || "Failed to fetch course information."
            );

            setCourse(null);

        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let mounted = true;

        const checkExistingEnrollment = async () => {
            try {
                const authToken = token();

                if (!authToken) {
                    return;
                }

                const res = await fetch(
                    `${apiUrl}my-course-list/${id}`,
                    {
                        method: "GET",
                        headers: {
                            Accept: "application/json",
                            Authorization: `Bearer ${authToken}`,
                        },
                    }
                );

                const result = await res.json();

                // Only redirect when BOTH conditions are verified.
                const alreadyEnrolled =
                    res.ok &&
                    result.status === true &&
                    result.course &&
                    result.enrollment?.status === "active" &&
                    result.payment?.status === "paid";

                if (alreadyEnrolled && mounted) {
                    navigate(
                        PUBLIC_ROUTES.PAID_CHECKOUT_3.replace(
                            ":id",
                            String(id)
                        ),
                        {
                            replace: true,
                            state: {
                                course: result.course,
                                enrollment: result.enrollment,
                                payment: result.payment,
                            },
                        }
                    );
                }

            } catch (error) {
                console.error(
                    "Existing enrollment check failed:",
                    error
                );

            } finally {
                if (mounted) {
                    setCheckingEnrollment(false);
                }
            }
        };

        checkExistingEnrollment();

        return () => {
            mounted = false;
        };

    }, [id, navigate]);

    useEffect(() => {
        fetchCourse();
    }, [id]);

    /*
    |--------------------------------------------------------------------------
    | Course Information
    |--------------------------------------------------------------------------
    */

    const courseInfo = useMemo(() => {
        if (!course) return null;

        return {
            id: course.id,
            title: getLocalizedValue(course.title),
            description: getLocalizedValue(course.description),
            image: course.thumbnail || null,
            price: Number(course.price ?? 0),
            lessonCount: course.lessons_count ?? 0,
            level: course.difficulty_level || null,
            courseFormat:
                course.course_format ??
                course.course_formate ??
                null,
        };
    }, [course, i18n.language]);

    const hasMaterials = Boolean(
        course?.modules?.some(module =>
            module.lessons?.some(lesson => lesson.has_materials)
        )
    );

    /*
    |--------------------------------------------------------------------------
    | Navigation
    |--------------------------------------------------------------------------
    */

    const goToPaymentVerification = (orderId, attemptFailed = false) => {
        if (!orderId) return;

        navigate(
            PUBLIC_ROUTES.PAID_CHECKOUT_VERIFY
                .replace(":id", String(id))
                .replace(":orderId", encodeURIComponent(orderId)),
            {
                state: {
                    course: courseInfo,
                    attemptFailed,
                },
            }
        );
    };

    const handleBack = () => {
        navigate(
            PUBLIC_ROUTES.PAID_CHECKOUT_1.replace(":id", id)
        );
    };

    const handleCoursePage = () => {
        navigate(-1);
    };

    const completeEnrollment = (result) => {
        paymentAttemptFailedRef.current = false;

        toast.success(
            "Payment successful! Your course enrollment is active."
        );

        setPaymentConfirmation(null);
        setActiveOrderId(null);

        navigate(
            PUBLIC_ROUTES.PAID_CHECKOUT_3.replace(
                ":id",
                String(id)
            ),
            {
                state: {
                    course: courseInfo,
                    payment: result.payment,
                    enrollment: result.enrollment,
                },
            }
        );
    };


    /*
    |--------------------------------------------------------------------------
    | Verify Payment With Laravel - Immediate Navigation
    |--------------------------------------------------------------------------
    */

    const verifyPayment = async (response) => {
        const authToken = token();
        const orderId = response.razorpay_order_id;

        if (!orderId) {
            toast.error("Payment order ID is missing.");
            setProcessing(false);
            return;
        }

        setActiveOrderId(orderId);

        // Show the verification page immediately.
        goToPaymentVerification(orderId, false);

        if (!authToken) {
            console.error(
                "Authentication token missing during payment verification."
            );
            return;
        }

        // Send the signature to Laravel without delaying navigation.
        try {
            const res = await fetch(`${apiUrl}payments/verify`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${authToken}`,
                    Accept: "application/json",
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                }),
            });

            const result = await res.json();

            if (
                !res.ok ||
                result.payment_status !== "paid" ||
                result.enrollment_status !== "active"
            ) {
                console.info(
                    "Immediate payment confirmation is pending.",
                    result
                );
            }

            // Do not navigate here.
            // The verification page owns the final success transition.

        } catch (error) {
            console.error(
                "Payment verification request failed:",
                error
            );

            // The verification page continues checking backend status.
        }
    };

    /*
    |--------------------------------------------------------------------------
    | Create Order & Open Razorpay Checkout
    |--------------------------------------------------------------------------
    */

    const handlePayment = async () => {
        if (
            processing ||
            paymentConfirmation === "checking" ||
            paymentConfirmation === "pending" ||
            paymentConfirmation === "attention"
        ) {
            return;
        }

        if (!courseInfo || courseInfo.price <= 0) {
            toast.error("This is not a paid course.");
            return;
        }

        const authToken = token();

        if (!authToken) {
            toast.error("Please log in to continue.");
            return;
        }

        if (!razorpayLoaded || !window.Razorpay) {
            toast.error(
                "Payment gateway is not ready. Please try again."
            );
            return;
        }

        let orderId = null;

        try {
            setProcessing(true);
            setOpeningCheckout(true);

            // A new order starts with no previous failed-attempt state.
            paymentAttemptFailedRef.current = false;

            // Step 1: Create payment order on Laravel.
            const orderRes = await fetch(
                `${apiUrl}courses/${id}/payment/order`,
                {
                    method: "POST",
                    headers: {
                        Accept: "application/json",
                        Authorization: `Bearer ${authToken}`,
                    },
                }
            );

            const orderResult = await orderRes.json();

            if (!orderRes.ok || !orderResult.payment) {
                throw new Error(
                    orderResult.message ||
                    "Unable to create payment order."
                );
            }

            const order = orderResult.payment;

            orderId = order.order_id;

            setActiveOrderId(orderId);
            setPaymentConfirmation(null);

            if (
                !orderId ||
                !Number.isInteger(Number(order.amount)) ||
                Number(order.amount) <= 0
            ) {
                throw new Error(
                    "Invalid payment order response from server."
                );
            }

            const razorpayKey = orderResult.razorpay_key;

            if (!razorpayKey) {
                throw new Error(
                    "Razorpay key was not returned by the server."
                );
            }

            // Step 2: Configure Razorpay Checkout.
            const options = {
                key: razorpayKey,

                amount: order.amount,

                currency: order.currency || "INR",

                name: "Jigyasa Classes",

                description: courseInfo.title,

                order_id: orderId,

                image: undefined,

                theme: {
                    color: "#075bea",
                },

                // Step 3: Razorpay reports successful payment.

                handler: async (response) => {
                    // A successful attempt supersedes an earlier failed attempt.
                    paymentAttemptFailedRef.current = false;
                    await verifyPayment(response);
                },

                modal: {
                    ondismiss: () => {
                        setProcessing(false);
                        setOpeningCheckout(false);

                        // Stay on Step 2 when Razorpay Checkout is closed.
                        // Closing Checkout does not confirm payment failure.
                        // Preserve any actual payment.failed feedback.
                    },
                },
            };

            const razorpay = new window.Razorpay(options);

            // A failed attempt does not mean the entire order has failed.
            // Keep the order ID because another attempt may succeed.
            razorpay.on("payment.failed", (response) => {
                console.error(
                    "Razorpay payment attempt failed:",
                    response.error
                );

                paymentAttemptFailedRef.current = true;

                setProcessing(false);
                setOpeningCheckout(false);
                setActiveOrderId(orderId);
                setPaymentConfirmation("failed");

                toast.info(
                    response.error?.description ||
                    "This payment attempt was unsuccessful. You can try again."
                );
            });

            razorpay.open();

            // Razorpay Checkout now owns the payment interaction.
            // Remove our loading overlay so it doesn't cover the modal.
            setOpeningCheckout(false);

        } catch (error) {
            console.error("Payment initiation error:", error);

            toast.error(
                error.message ||
                "Unable to start payment."
            );

            setProcessing(false);
            setOpeningCheckout(false);
        }
    };

    /*
    |--------------------------------------------------------------------------
    | Loading
    |--------------------------------------------------------------------------
    */

    if (loading || checkingEnrollment) {
        return (
            <>
                <HeaderUi />

                <div className="free-checkout-loading">
                    <div className="spinner-border text-primary" />

                    <h5 className="mt-3">
                        Loading...
                    </h5>

                    <small className="text-muted">
                        Please wait while we fetch your course information.
                    </small>
                </div>

                <FooterUi />
            </>
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Course Not Found
    |--------------------------------------------------------------------------
    */

    if (!course || !courseInfo) {
        return (
            <>
                <HeaderUi />

                <div className="free-checkout-error">
                    <FontAwesomeIcon
                        icon={faBook}
                        className="error-icon"
                    />

                    <h4>Course Not Found</h4>

                    <p className="text-muted">
                        We couldn't find the course you're trying to enroll in.
                    </p>

                    <button
                        className="btn btn-primary"
                        onClick={handleCoursePage}
                    >
                        <FontAwesomeIcon
                            icon={faArrowLeft}
                            className="me-2"
                        />
                        Go Back
                    </button>
                </div>

                <FooterUi />
            </>
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Paid Course Validation
    |--------------------------------------------------------------------------
    */

    if (courseInfo.price <= 0) {
        return (
            <>
                <HeaderUi />

                <div className="free-checkout-error">
                    <FontAwesomeIcon
                        icon={faBook}
                        className="error-icon"
                    />

                    <h4>This is a Free Course</h4>

                    <p className="text-muted">
                        Please continue through the free enrollment process.
                    </p>

                    <button
                        className="btn btn-primary"
                        onClick={handleCoursePage}
                    >
                        Back to Course
                    </button>
                </div>

                <FooterUi />
            </>
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Main UI
    |--------------------------------------------------------------------------
    */

    return (
        <>
            <HeaderUi />

            <div className="free-checkout-page">

                {/* Checkout Banner */}

                <section className="free-checkout-banner">
                    <div className="container bg-blur">

                        <div className="checkout-banner-content">

                            <div className="checkout-banner-icon">
                                <FontAwesomeIcon icon={faCreditCard} />
                            </div>

                            <div>
                                <h2>Checkout</h2>

                                <div className="checkout-breadcrumbs">

                                    <Link to="/">Home</Link>

                                    <FontAwesomeIcon icon={faAngleRight} />

                                    <Link to="/courses">Courses</Link>

                                    <FontAwesomeIcon icon={faAngleRight} />

                                    <span className="breadcrumb-course-title text-light">
                                        {courseInfo.title}
                                    </span>

                                    <FontAwesomeIcon icon={faAngleRight} />

                                    <span className="text-light">
                                        Payment
                                    </span>

                                </div>
                            </div>

                        </div>

                    </div>
                </section>


                {/* Checkout Content */}

                <section className="free-checkout-content">
                    <div className="container">

                        <div className="row g-4">

                            {/* LEFT COLUMN */}

                            <div className="col-lg-8">

                                <div className="free-checkout-main-card">

                                    {/* Stepper */}

                                    <div className="checkout-stepper">

                                        <div className="checkout-step completed">
                                            <div className="step-circle">
                                                <FontAwesomeIcon icon={faCheck} />
                                            </div>
                                            <span>Checkout</span>
                                        </div>

                                        <div className="step-line active" />

                                        <div className="checkout-step active">
                                            <div className="step-circle">2</div>
                                            <span>Payment</span>
                                        </div>

                                        <div className="step-line" />

                                        <div className="checkout-step">
                                            <div className="step-circle">3</div>
                                            <span>Enrollment</span>
                                        </div>

                                    </div>


                                    {/* Payment Heading */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">
                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faCreditCard} />
                                            </span>

                                            <h4>Make Payment</h4>
                                        </div>

                                        <p className="confirmation-description">
                                            Complete your payment to enroll in this course.
                                        </p>

                                    </div>


                                    {/* Course Details */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">
                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faBookOpen} />
                                            </span>

                                            <h4>Course Details</h4>
                                        </div>

                                        <div className="checkout-course-details">

                                            <div className="checkout-course-image">

                                                {courseInfo.image ? (
                                                    <img
                                                        src={courseInfo.image}
                                                        alt={courseInfo.title}
                                                    />
                                                ) : (
                                                    <div className="course-image-placeholder">
                                                        <FontAwesomeIcon icon={faGraduationCap} />
                                                    </div>
                                                )}

                                            </div>

                                            <div className="checkout-course-info">

                                                <h3 className="text-capitalize">
                                                    {courseInfo.title}
                                                </h3>

                                                {courseInfo.description && (
                                                    <p className="description-clamp">{courseInfo.description}</p>
                                                )}

                                                <div className="checkout-course-meta my-2">

                                                    <span>
                                                        <FontAwesomeIcon icon={faCirclePlay} />
                                                        {courseInfo.lessonCount} Lessons
                                                    </span>

                                                    {courseInfo.level && (
                                                        <span>
                                                            <FontAwesomeIcon icon={faSignal} />
                                                            {courseInfo.level}
                                                        </span>
                                                    )}

                                                </div>

                                                <div className="checkout-course-meta my-1">

                                                    <span>
                                                        <FontAwesomeIcon
                                                            icon={
                                                                hasMaterials
                                                                    ? faFileCircleCheck
                                                                    : faFileCircleXmark
                                                            }
                                                            className={
                                                                hasMaterials
                                                                    ? "text-success"
                                                                    : "text-danger"
                                                            }
                                                        />

                                                        {hasMaterials
                                                            ? "Materials Available"
                                                            : "No Materials"}
                                                    </span>

                                                    {courseInfo.courseFormat && (
                                                        <span>
                                                            <FontAwesomeIcon icon={faDiagramProject} />
                                                            {courseInfo.courseFormat}
                                                        </span>
                                                    )}

                                                </div>

                                            </div>

                                        </div>

                                    </div>


                                    {/* Price Breakdown */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">
                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faLayerGroup} />
                                            </span>

                                            <h4>Price Breakdown</h4>
                                        </div>

                                        <div className="enrollment-price-body">

                                            <div className="enrollment-price-row">
                                                <span>Course Price</span>

                                                <strong>
                                                    ₹{courseInfo.price.toFixed(2)}
                                                </strong>
                                            </div>

                                            <div className="enrollment-price-total">
                                                <strong>Total Payable</strong>

                                                <strong>
                                                    ₹{courseInfo.price.toFixed(2)}
                                                </strong>
                                            </div>

                                        </div>

                                    </div>


                                    {/* Payment Method */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">
                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faCreditCard} />
                                            </span>

                                            <h4>Payment Method</h4>
                                        </div>

                                        <div className="paid-payment-method">

                                            <div className="paid-payment-selected">

                                                <span className="payment-radio">
                                                    <FontAwesomeIcon icon={faCircleCheck} />
                                                </span>

                                                <strong>
                                                    Pay with Razorpay
                                                    <small>(Recommended)</small>
                                                </strong>

                                                <span className="razorpay-brand">
                                                    Razorpay
                                                </span>

                                            </div>

                                            <div className="paid-payment-options">

                                                <span>UPI</span>
                                                <span>Cards</span>
                                                <span>Net Banking</span>
                                                <span>Wallets</span>

                                            </div>

                                            <p className="payment-method-note">
                                                Choose your preferred payment option securely
                                                inside Razorpay Checkout.
                                            </p>

                                        </div>

                                    </div>

                                    {/* Payment Attempt Feedback */}

                                    {paymentConfirmation === "failed" && (
                                        <div
                                            className="alert alert-danger mt-4"
                                            role="status"
                                        >
                                            <div className="d-flex align-items-center gap-2 mb-2">
                                                <FontAwesomeIcon icon={faCircleCheck} />

                                                <strong>
                                                    Payment Attempt Unsuccessful
                                                </strong>
                                            </div>

                                            <p className="mb-0">
                                                This payment attempt was unsuccessful.
                                                You can try again. If you already completed
                                                another payment attempt, check its final
                                                confirmation before making another payment.
                                            </p>
                                        </div>
                                    )}

                                    {/* Actions */}

                                    <div className="checkout-actions">

                                        <button
                                            type="button"
                                            className="checkout-back-btn"
                                            onClick={handleBack}
                                            disabled={processing}
                                        >
                                            <FontAwesomeIcon icon={faArrowLeft} />
                                            Back
                                        </button>

                                        <button
                                            type="button"
                                            className="checkout-primary-btn"
                                            onClick={handlePayment}
                                            disabled={
                                                processing ||
                                                !razorpayLoaded ||
                                                paymentConfirmation === "checking" ||
                                                paymentConfirmation === "pending" ||
                                                paymentConfirmation === "attention"
                                            }
                                        >
                                            {processing ? (
                                                <>
                                                    <span className="spinner-border spinner-border-sm" />
                                                    {paymentConfirmation === "checking"
                                                    ? "Confirming Payment..."
                                                    : "Processing..."}
                                                </>
                                            ) : (
                                                <>
                                                    <FontAwesomeIcon icon={faLock} />
                                                    Pay ₹{courseInfo.price.toFixed(2)} & Enroll
                                                </>
                                            )}
                                        </button>

                                    </div>

                                    {!razorpayLoaded && (
                                        <p className="text-center text-muted mt-3">
                                            Loading secure payment gateway...
                                        </p>
                                    )}

                                </div>

                            </div>


                            {/* RIGHT COLUMN */}

                            <div className="col-lg-4">

                                <div className="checkout-sidebar">

                                    {/* Secure Payment */}

                                    <div className="checkout-sidebar-card">

                                        <div className="sidebar-card-heading">

                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faShieldHalved} />
                                            </span>

                                            <h4>Secure Payment</h4>

                                        </div>

                                        <div className="secure-enrollment-body">

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Payments processed by Razorpay
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Secure payment processing
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Course enrollment after confirmation
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Multiple payment options
                                            </div>

                                        </div>

                                        <div className="razorpay-secure-footer">
                                            <strong>Razorpay</strong>
                                            <span>
                                                <FontAwesomeIcon icon={faLock} />
                                                Secure Checkout
                                            </span>
                                        </div>

                                    </div>


                                    {/* Course Benefits */}

                                    <div className="checkout-sidebar-card">

                                        <div className="sidebar-card-heading">

                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faGraduationCap} />
                                            </span>

                                            <h4>You'll Get</h4>

                                        </div>

                                        <div className="secure-enrollment-body">

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Full course access
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                All published lessons and materials
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Learn at your own pace
                                            </div>

                                        </div>

                                    </div>

                                </div>

                            </div>

                        </div>

                    </div>
                </section>

            </div>

            <FooterUi />

            {/* Secure Payment Preparation Overlay */}

            {openingCheckout && (
                <div
                    className="payment-opening-overlay"
                    role="status"
                    aria-live="polite"
                >
                    <div className="payment-opening-card">

                        <div className="payment-opening-spinner">
                            <span className="spinner-border text-primary" />
                        </div>

                        <h4>Preparing Secure Payment</h4>

                        <p>
                            We're creating your payment order and
                            connecting to Razorpay.
                        </p>

                        <small>
                            Please don't refresh or close this page.
                        </small>

                    </div>
                </div>
            )}

        </>
    );
};

export default PaidCourseEnrollStep2;