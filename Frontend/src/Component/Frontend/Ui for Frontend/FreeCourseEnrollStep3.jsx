import React, { useEffect, useMemo, useState } from "react";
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
    faBookOpen,
    faPlay,
    faBookmark,
    faArrowRight,
    faFileLines,
    faHouse,
    faList,
} from "@fortawesome/free-solid-svg-icons";

import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";

import { apiUrl, token } from "../../Common/http";
import { COURSE_ROUTES, PUBLIC_ROUTES } from "../../../constants/nevigation/routes";

/*
|--------------------------------------------------------------------------
| Update these paths to match your actual React Router routes.
|--------------------------------------------------------------------------
*/

const FreeCourseEnrollStep3 = () => {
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

    const [alreadyEnrolled] = useState(
        navigationState.alreadyEnrolled || false
    );

    const [loading, setLoading] = useState(true);
    const [verified, setVerified] = useState(false);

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
    | Verify Enrollment From Backend
    |--------------------------------------------------------------------------
    |
    | Uses your existing protected endpoint:
    | GET /api/my-course-list/{courseId}
    |
    | This prevents the success page from trusting navigation state alone.
    |
    */

    const verifyEnrollment = async () => {
        try {
            setLoading(true);
            setVerified(false);

            const authToken = token();

            if (!authToken) {
                throw new Error("Please log in to view your enrollment.");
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
                    result.message || "We couldn't verify your enrollment."
                );
            }

            // Course access is confirmed by the backend.
            setCourse(result.course);

            // Use enrollment details returned by Step 2.
            setEnrollment(navigationState.enrollment || null);

            setVerified(true);

        } catch (error) {
            console.error("Enrollment verification error:", error);

            toast.error(
                error.message || "Failed to verify enrollment."
            );

            setVerified(false);

        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        verifyEnrollment();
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

            image: course.thumbnail || null,

            lessonCount:
                course.lessons_count ??
                course.total_lessons ??
                0,

            hasMaterials: Boolean(course.has_materials),
        };
    }, [course, i18n.language]);

    /*
    |--------------------------------------------------------------------------
    | Enrollment Date
    |--------------------------------------------------------------------------
    */

    const enrollmentDate = enrollment?.enrolled_at
        ? new Date(enrollment.enrolled_at).toLocaleString(
            i18n.language === "hi" ? "hi-IN" : "en-IN",
            {
                day: "2-digit",
                month: "short",
                year: "numeric",
            }
        )
        : null;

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
                        Please wait while we confirm your course access.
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

    if (!verified || !courseInfo) {
        return (
            <>
                <HeaderUi />

                <div className="free-checkout-error">

                    <FontAwesomeIcon
                        icon={faBook}
                        className="error-icon"
                    />

                    <h4>Enrollment Could Not Be Verified</h4>

                    <p className="text-muted">
                        We couldn't confirm your enrollment or course access.
                        Please check your enrolled courses or try again.
                    </p>

                    <div className="d-flex flex-wrap justify-content-center gap-2">

                        <button
                            className="btn btn-primary"
                            onClick={verifyEnrollment}
                        >
                            Try Again
                        </button>

                        <button
                            className="btn btn-outline-primary"
                            onClick={handleMyEnrollments}
                        >
                            My Enrollments
                        </button>

                    </div>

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

                                    <span>Confirmation</span>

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

                                <div className="enrollment-success-illustration">

                                    <div className="success-illustration-circle">
                                        <FontAwesomeIcon icon={faGraduationCap} />
                                    </div>

                                    <span className="success-check-icon">
                                        <FontAwesomeIcon icon={faCheck} />
                                    </span>

                                    <span className="success-decoration decoration-one" />
                                    <span className="success-decoration decoration-two" />
                                    <span className="success-decoration decoration-three" />
                                    <span className="success-decoration decoration-four" />

                                </div>


                                <h2>Enrollment Successful!</h2>

                                <p className="success-description">
                                    You have been successfully enrolled in
                                    <strong> {courseInfo.title}</strong>.
                                </p>


                                {/* Free Course Notice */}

                                <div className="success-free-notice">

                                    <div className="success-notice-icon">
                                        <FontAwesomeIcon icon={faCheck} />
                                    </div>

                                    <div>
                                        <h4>
                                            {alreadyEnrolled
                                                ? "You're Already Enrolled!"
                                                : "This is a Free Course"}
                                        </h4>

                                        <p>
                                            You now have access to the published
                                            lessons and available study materials.
                                        </p>
                                    </div>

                                </div>


                                {/* Enrollment Details */}

                                {enrollment && (
                                    <div className="success-enrollment-details">

                                        <div className="success-detail-item">
                                            <span>Course Price</span>
                                            <strong>₹0</strong>
                                        </div>

                                        <div className="success-detail-item">
                                            <span>Enrollment Status</span>
                                            <strong className="success-status">
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Active
                                            </strong>
                                        </div>

                                        {enrollmentDate && (
                                            <div className="success-detail-item">
                                                <span>Enrollment Date</span>
                                                <strong>{enrollmentDate}</strong>
                                            </div>
                                        )}

                                    </div>
                                )}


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

                                    <h4>What You Can Do Now?</h4>

                                    <div className="row g-3">

                                        <div className="col-md-4">
                                            <div className="success-next-card">

                                                <span className="next-card-icon">
                                                    <FontAwesomeIcon icon={faPlay} />
                                                </span>

                                                <h5>Start Learning</h5>

                                                <p>
                                                    Watch lessons and access your course content.
                                                </p>

                                            </div>
                                        </div>


                                        <div className="col-md-4">
                                            <div className="success-next-card">

                                                <span className="next-card-icon">
                                                    <FontAwesomeIcon icon={faFileLines} />
                                                </span>

                                                <h5>Study Materials</h5>

                                                <p>
                                                    Access available study materials inside your course.
                                                </p>

                                            </div>
                                        </div>


                                        <div className="col-md-4">
                                            <div className="success-next-card">

                                                <span className="next-card-icon">
                                                    <FontAwesomeIcon icon={faBookmark} />
                                                </span>

                                                <h5>Explore More Courses</h5>

                                                <p>
                                                    Discover more courses on Jigyasa Classes.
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
                                        <FontAwesomeIcon icon={faArrowRight} />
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

export default FreeCourseEnrollStep3;