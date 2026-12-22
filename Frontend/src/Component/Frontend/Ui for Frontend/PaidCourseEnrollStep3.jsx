
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
    faAngleRight,
    faBook,
    faCheck,
    faCircleCheck,
    faGraduationCap,
    faPlay,
    faBookmark,
    faArrowRight,
    faFileLines,
    faList,
    faCopy,
    faCreditCard,
    faShieldHalved,
    faWallet,
    faCalendarCheck,
    faClock,
} from "@fortawesome/free-solid-svg-icons";

import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";

import { apiUrl, token } from "../../Common/http";
import { COURSE_ROUTES, PUBLIC_ROUTES } from "../../../constants/nevigation/routes";

/*
|--------------------------------------------------------------------------
| Navigation Paths
|--------------------------------------------------------------------------
*/

const getStudentCoursePath = (id) => `/my-courses/${id}`;

const PaidCourseEnrollStep3 = () => {

    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { i18n } = useTranslation();

    const navigationState = location.state || {};

    const [course, setCourse] = useState(
        navigationState.course || null
    );

    const [enrollment, setEnrollment] = useState(
        navigationState.enrollment || null
    );

    const [payment, setPayment] = useState(
        navigationState.payment || null
    );

    const [loading, setLoading] = useState(true);
    const [verified, setVerified] = useState(false);
    const [copied, setCopied] = useState(false);


    /*
    |--------------------------------------------------------------------------
    | Language Helper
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
    | Verify Enrollment & Payment From Backend
    |--------------------------------------------------------------------------
    |
    | GET /api/my-course-list/{courseId}
    |
    | Backend verifies course access and returns:
    | - Course information
    | - Active enrollment
    | - Associated successful payment
    |
    | Navigation state is only an initial fallback.
    | The backend response is always authoritative.
    |
    */

    const verifyEnrollment = useCallback(async () => {

        try {

            setLoading(true);
            setVerified(false);

            const authToken = token();

            if (!authToken) {
                throw new Error(
                    "Please log in to view your enrollment."
                );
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

            if (!res.ok || !result.status || !result.course) {
                throw new Error(
                    result.message ||
                    "We couldn't verify your course enrollment."
                );
            }

            /*
            |--------------------------------------------------------------------------
            | Verify Active Enrollment
            |--------------------------------------------------------------------------
            */

            if (
                !result.enrollment ||
                result.enrollment.status !== "active"
            ) {
                throw new Error(
                    "Your active enrollment could not be confirmed."
                );
            }

            /*
            |--------------------------------------------------------------------------
            | Verify Successful Payment
            |--------------------------------------------------------------------------
            */

            if (
                !result.payment ||
                result.payment.status !== "paid"
            ) {
                throw new Error(
                    "Your payment could not be confirmed. Please contact support if money was deducted."
                );
            }

            /*
            |--------------------------------------------------------------------------
            | Store Backend-Verified Information
            |--------------------------------------------------------------------------
            */

            setCourse(result.course);

            setEnrollment(result.enrollment);

            setPayment(result.payment);

            setVerified(true);

        } catch (error) {

            console.error(
                "Paid enrollment verification error:",
                error
            );

            toast.error(
                error.message ||
                "Failed to verify your enrollment."
            );

            setVerified(false);

        } finally {

            setLoading(false);

        }

    }, [id]);


    useEffect(() => {

        verifyEnrollment();

    }, [verifyEnrollment]);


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

            image: course.thumbnail || null,

            lessonCount:
                course.lessons_count ??
                course.total_lessons ??
                0,

        };

    }, [course, i18n.language]);


    /*
    |--------------------------------------------------------------------------
    | Payment Information
    |--------------------------------------------------------------------------
    */

    const paymentInfo = useMemo(() => {

        if (!payment) return null;

        /*
        |--------------------------------------------------------------------------
        | Amount Conversion
        |--------------------------------------------------------------------------
        |
        | amount_paise is the preferred backend field.
        | Fallback to amount, which is already in rupees.
        |
        */

        const amount = payment.amount_paise !== undefined
            ? Number(payment.amount_paise) / 100
            : Number(payment.amount ?? 0);

        return {

            transactionId:
                payment.transaction_id ||
                payment.gateway_payment_id ||
                "",

            orderId:
                payment.order_id ||
                payment.gateway_order_id ||
                "",

            amount,

            currency: payment.currency || "INR",

            method: payment.method || payment.payment_method || null,

            paidAt: payment.paid_at || null,

        };

    }, [payment]);


    /*
    |--------------------------------------------------------------------------
    | Format Currency
    |--------------------------------------------------------------------------
    */

    const formattedAmount = useMemo(() => {

        if (!paymentInfo) return "";

        return new Intl.NumberFormat(
            i18n.language === "hi" ? "hi-IN" : "en-IN",
            {
                style: "currency",
                currency: paymentInfo.currency,
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }
        ).format(paymentInfo.amount);

    }, [paymentInfo, i18n.language]);


    /*
    |--------------------------------------------------------------------------
    | Payment Method Display
    |--------------------------------------------------------------------------
    */

    const paymentMethod = useMemo(() => {

        if (!paymentInfo?.method) {
            return "Razorpay";
        }

        const method = paymentInfo.method.toLowerCase();

        const methodNames = {
            upi: "UPI",
            card: "Card",
            netbanking: "Net Banking",
            wallet: "Wallet",
            emi: "EMI",
            paylater: "Pay Later",
        };

        return `Razorpay (${methodNames[method] || paymentInfo.method})`;

    }, [paymentInfo]);


    /*
    |--------------------------------------------------------------------------
    | Payment Date & Time
    |--------------------------------------------------------------------------
    */

    const paymentDateTime = useMemo(() => {

        if (!paymentInfo?.paidAt) return null;

        const date = new Date(paymentInfo.paidAt);

        if (Number.isNaN(date.getTime())) return null;

        return date.toLocaleString(
            i18n.language === "hi" ? "hi-IN" : "en-IN",
            {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
            }
        );

    }, [paymentInfo, i18n.language]);


    /*
    |--------------------------------------------------------------------------
    | Copy Transaction ID
    |--------------------------------------------------------------------------
    */

    const handleCopyTransactionId = async () => {

        if (!paymentInfo?.transactionId) {
            toast.error("Transaction ID is unavailable.");
            return;
        }

        try {

            await navigator.clipboard.writeText(
                paymentInfo.transactionId
            );

            setCopied(true);

            toast.success("Transaction ID copied!");

            setTimeout(() => {
                setCopied(false);
            }, 2000);

        } catch (error) {

            console.error("Copy transaction ID error:", error);

            toast.error("Unable to copy transaction ID.");

        }

    };


    /*
    |--------------------------------------------------------------------------
    | Navigation
    |--------------------------------------------------------------------------
    */

    const handleGoToCourse = () => {
        try {
            // Reuse already fetched course information.
            const modules = course?.modules || [];

            const firstLesson = modules
                .flatMap((module) => module.lessons || [])
                .find((lesson) => lesson.status === "published");

            if (!firstLesson) {
                toast.info("No published lessons are available yet.");
                return;
            }

            // Navigate immediately.
            navigate(
                PUBLIC_ROUTES.LESSON_PLAYER
                    .replace(":courseId", String(id))
                    .replace(":lessonId", String(firstLesson.id)),
                {
                    state: {
                        returnTo: COURSE_ROUTES.MY_COURSE_LIST,
                    },
                }
            );

        } catch (error) {
            console.error("Course navigation error:", error);
            toast.error("Unable to open course.");
        }
    };

    const handleMyEnrollments = () => {

        navigate(COURSE_ROUTES.MY_COURSE_LIST);

    };

    const handleExploreCourses = () => {

        navigate("/courses");

    };    


    /*
    |--------------------------------------------------------------------------
    | Loading
    |--------------------------------------------------------------------------
    */

    if (loading) {

        return (
            <>
                <HeaderUi />

                <div className="free-checkout-loading">

                    <div className="spinner-border text-primary" />

                    <h5 className="mt-3">
                        Verifying Your Enrollment...
                    </h5>

                    <small className="text-muted">
                        Please wait while we confirm your payment
                        and course access.
                    </small>

                </div>

                <FooterUi />
            </>
        );

    }


    /*
    |--------------------------------------------------------------------------
    | Verification Failed
    |--------------------------------------------------------------------------
    */

    if (!verified || !courseInfo || !paymentInfo) {

        return (
            <>
                <HeaderUi />

                <div className="free-checkout-error">

                    <FontAwesomeIcon
                        icon={faShieldHalved}
                        className="error-icon"
                    />

                    <h4>
                        Enrollment Could Not Be Verified
                    </h4>

                    <p className="text-muted">
                        We couldn't confirm your payment or course access.
                        If your payment was deducted, please contact support
                        with your transaction details.
                    </p>

                    <div className="d-flex flex-wrap justify-content-center gap-2">

                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={verifyEnrollment}
                        >
                            Try Again
                        </button>

                        <button
                            type="button"
                            className="btn btn-outline-primary"
                            onClick={handleMyEnrollments}
                        >
                            My Enrollments
                        </button>

                    </div>

                    {paymentInfo?.transactionId && (
                        <small className="d-block mt-3 text-muted">
                            Transaction ID: {paymentInfo.transactionId}
                        </small>
                    )}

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
                                <FontAwesomeIcon icon={faGraduationCap} />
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
                                        Enrolled
                                    </span>

                                </div>

                            </div>

                        </div>

                    </div>

                </section>


                {/* Enrollment Success */}

                <section className="free-checkout-content">

                    <div className="container">

                        <div className="free-enrollment-success-card">

                            {/* Stepper */}

                            <div className="checkout-stepper">

                                <div className="checkout-step completed">

                                    <div className="step-circle">
                                        <FontAwesomeIcon icon={faCheck} />
                                    </div>

                                    <span>Checkout</span>

                                </div>

                                <div className="step-line active" />

                                <div className="checkout-step completed">

                                    <div className="step-circle">
                                        <FontAwesomeIcon icon={faCheck} />
                                    </div>

                                    <span>Payment</span>

                                </div>

                                <div className="step-line active" />

                                <div className="checkout-step active">

                                    <div className="step-circle">
                                        3
                                    </div>

                                    <span>Enrolled</span>

                                </div>

                            </div>


                            {/* Success Content */}

                            <div className="enrollment-success-content">

                                {/* Success Illustration */}

                                <div className="enrollment-success-illustration">

                                    <div className="success-illustration-circle">

                                        <FontAwesomeIcon
                                            icon={faGraduationCap}
                                        />

                                    </div>

                                    <span className="success-check-icon">

                                        <FontAwesomeIcon icon={faCheck} />

                                    </span>

                                    <span className="success-decoration decoration-one" />

                                    <span className="success-decoration decoration-two" />

                                    <span className="success-decoration decoration-three" />

                                    <span className="success-decoration decoration-four" />

                                </div>


                                {/* Success Message */}

                                <h2>
                                    Enrollment Successful!
                                </h2>

                                <p className="success-description">

                                    Your payment of{" "}

                                    <strong>{formattedAmount}</strong>{" "}

                                    was successful and you are now enrolled
                                    in{" "}

                                    <strong>{courseInfo.title}</strong>.

                                </p>


                                {/* Payment Details */}

                                <div className="success-payment-details">

                                    <div className="success-payment-heading">

                                        <FontAwesomeIcon
                                            icon={faCircleCheck}
                                        />

                                        <h4>Payment Details</h4>

                                    </div>


                                    <div className="success-payment-grid">

                                        {/* Transaction ID */}

                                        <div className="success-payment-item">

                                            <span>
                                                Transaction ID
                                            </span>

                                            <div className="success-transaction-value">

                                                <strong>
                                                    {paymentInfo.transactionId || "Unavailable"}
                                                </strong>

                                                {paymentInfo.transactionId && (

                                                    <button
                                                        type="button"
                                                        className="success-copy-btn"
                                                        onClick={handleCopyTransactionId}
                                                        title="Copy Transaction ID"
                                                        aria-label="Copy Transaction ID"
                                                    >
                                                        <FontAwesomeIcon
                                                            icon={
                                                                copied
                                                                    ? faCheck
                                                                    : faCopy
                                                            }
                                                        />
                                                    </button>

                                                )}

                                            </div>

                                        </div>


                                        {/* Amount Paid */}

                                        <div className="success-payment-item">

                                            <span>
                                                Amount Paid
                                            </span>

                                            <strong>
                                                {formattedAmount}
                                            </strong>

                                        </div>


                                        {/* Payment Method */}

                                        <div className="success-payment-item">

                                            <span>
                                                Payment Method
                                            </span>

                                            <strong className="success-payment-method">

                                                <FontAwesomeIcon
                                                    icon={faCreditCard}
                                                />

                                                {paymentMethod}

                                            </strong>

                                        </div>


                                        {/* Date & Time */}

                                        <div className="success-payment-item">

                                            <span>
                                                Date & Time
                                            </span>

                                            <strong>
                                                {paymentDateTime || "Unavailable"}
                                            </strong>

                                        </div>

                                    </div>

                                </div>


                                {/* Main Actions */}

                                <div className="success-main-actions">

                                    <button
                                        type="button"
                                        className="success-primary-btn"
                                        onClick={handleGoToCourse}
                                    >

                                        <FontAwesomeIcon icon={faPlay} />

                                        Go to Course

                                    </button>


                                    <button
                                        type="button"
                                        className="success-secondary-btn"
                                        onClick={handleMyEnrollments}
                                    >

                                        <FontAwesomeIcon icon={faList} />

                                        My Enrollments

                                    </button>

                                </div>


                                {/* What You Can Do Now */}

                                <div className="success-next-section">

                                    <h4>
                                        What You Can Do Now?
                                    </h4>

                                    <div className="row g-3">

                                        {/* Start Learning */}

                                        <div className="col-md-4">

                                            <div className="success-next-card">

                                                <span className="next-card-icon">

                                                    <FontAwesomeIcon
                                                        icon={faPlay}
                                                    />

                                                </span>

                                                <h5>
                                                    Start Learning
                                                </h5>

                                                <p>
                                                    Access all lessons and
                                                    study materials.
                                                </p>

                                            </div>

                                        </div>


                                        {/* Download Certificate */}

                                        <div className="col-md-4">

                                            <div className="success-next-card">

                                                <span className="next-card-icon">

                                                    <FontAwesomeIcon
                                                        icon={faFileLines}
                                                    />

                                                </span>

                                                <h5>
                                                    Download Certificate
                                                </h5>

                                                <p>
                                                    Get your completion
                                                    certificate after finishing.
                                                </p>

                                            </div>

                                        </div>


                                        {/* Explore Courses */}

                                        <div className="col-md-4">

                                            <div
                                                className="success-next-card success-next-card-clickable"
                                                role="button"
                                                tabIndex={0}
                                                onClick={handleExploreCourses}
                                                onKeyDown={(event) => {
                                                    if (
                                                        event.key === "Enter" ||
                                                        event.key === " "
                                                    ) {
                                                        event.preventDefault();
                                                        handleExploreCourses();
                                                    }
                                                }}
                                            >

                                                <span className="next-card-icon">

                                                    <FontAwesomeIcon
                                                        icon={faBookmark}
                                                    />

                                                </span>

                                                <h5>
                                                    Explore More Courses
                                                </h5>

                                                <p>
                                                    Discover other courses
                                                    on Jigyasa Classes.
                                                </p>

                                            </div>

                                        </div>

                                    </div>

                                    <button
                                        type="button"
                                        className="success-explore-link"
                                        onClick={handleExploreCourses}
                                    >

                                        Explore Courses

                                        <FontAwesomeIcon
                                            icon={faArrowRight}
                                        />

                                    </button>

                                </div>

                            </div>

                        </div>

                    </div>

                </section>

            </div>

            <FooterUi />

        </>
    );

};

export default PaidCourseEnrollStep3;