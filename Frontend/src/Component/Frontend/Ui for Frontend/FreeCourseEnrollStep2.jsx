import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
    faAngleRight,
    faArrowLeft,
    faBookOpen,
    faCheck,
    faCircleCheck,
    faGift,
    faGraduationCap,
    faClipboardList,
    faShieldHalved,
    faVideo,
    faFileLines,
    faBook,
    faPlay,
    faCirclePlay,
    faSignal,
    faFileCircleCheck,
    faFileCircleXmark,
    faDiagramProject,
} from "@fortawesome/free-solid-svg-icons";

import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";

import { apiUrl, token } from "../../Common/http";
import { PUBLIC_ROUTES } from "../../../constants/nevigation/routes";


const FreeCourseEnrollStep2 = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { i18n } = useTranslation();

    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [enrolling, setEnrolling] = useState(false);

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
            console.error("Free checkout step 2 error:", error);

            toast.error(
                error.message || "Failed to fetch course information."
            );

            setCourse(null);

        } finally {
            setLoading(false);
        }
    };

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

            courseFormate: course.course_formate || null,

            hasMaterials: Boolean(course.has_materials),

            courseFormat:
                course.course_format ??
                course.course_formate ??
                null,
        };
    }, [course, i18n.language]);
    
  // Check If course have materials or not
  const hasMaterials = course?.modules?.some(module =>
    module.lessons?.some(lesson => lesson.has_materials)
  );
    /*
    |--------------------------------------------------------------------------
    | Navigation
    |--------------------------------------------------------------------------
    */

    const handleBack = () => {
        navigate(
            PUBLIC_ROUTES.FREE_CHECKOUT_1.replace(":id", id)
        );
    };

    const handleCoursePage = () => {
        navigate(-1);
    };

    /*
    |--------------------------------------------------------------------------
    | Confirm Free Enrollment
    |--------------------------------------------------------------------------
    */

    const handleConfirmEnrollment = async () => {
        if (!course || !courseInfo) return;

        if (courseInfo.price !== 0) {
            toast.error(
                "This is not a free course. Please use the paid checkout."
            );
            return;
        }

        if (!token()) {
            toast.error("Please log in to enroll in this course.");
            return;
        }

        try {
            setEnrolling(true);

            const res = await fetch(
                `${apiUrl}courses/${id}/enroll`,
                {
                    method: "POST",

                    headers: {
                        Accept: "application/json",
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token()}`,
                    },
                }
            );

            const result = await res.json();

            if (!res.ok || !result.status) {
                throw new Error(
                    result.message || "Enrollment failed."
                );
            }

            toast.success(
                result.message || "Successfully enrolled!"
            );

            navigate(
                PUBLIC_ROUTES.FREE_CHECKOUT_3.replace(":id", id),
                {
                    state: {
                        course: courseInfo,
                        enrollment: result.enrollment,
                        alreadyEnrolled:
                            res.status === 200,
                    },
                }
            );

        } catch (error) {
            console.error("Free enrollment error:", error);

            toast.error(
                error.message || "Something went wrong during enrollment."
            );

        } finally {
            setEnrolling(false);
        }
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

                    <h5 className="mt-3">Loading Confirmation...</h5>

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
    | Free Course Validation
    |--------------------------------------------------------------------------
    */

    if (courseInfo.price !== 0) {
        return (
            <>
                <HeaderUi />

                <div className="free-checkout-error">
                    <FontAwesomeIcon
                        icon={faBook}
                        className="error-icon"
                    />

                    <h4>This is a Paid Course</h4>

                    <p className="text-muted">
                        Please continue through the paid checkout process.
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
                                <FontAwesomeIcon icon={faClipboardList} />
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
                                        Confirmation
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

                                            <div className="step-circle">
                                                2
                                            </div>

                                            <span>Confirmation</span>

                                        </div>

                                        <div className="step-line" />

                                        <div className="checkout-step">

                                            <div className="step-circle">
                                                3
                                            </div>

                                            <span>Enrolled</span>

                                        </div>

                                    </div>


                                    {/* Confirmation Heading */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">

                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faClipboardList} />
                                            </span>

                                            <h4>Confirm Enrollment</h4>

                                        </div>

                                        <p className="confirmation-description">
                                            Please review your details before enrolling in the course.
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
                    
                                            <h3 className="text-capitalize">{courseInfo.title}</h3>
                    
                                            {courseInfo.description && (
                                                <p>{courseInfo.description}</p>
                                            )}
                    
                                            <div className="checkout-course-meta my-2 justify-content-between">
                    
                                                {/* Lesson Count */}
                                                {courseInfo.lessonCount !== null &&
                                                courseInfo.lessonCount !== undefined && (
                                                    <span>
                                                    <FontAwesomeIcon icon={faCirclePlay} />
                                                    {courseInfo.lessonCount} Lessons
                                                    </span>
                                                )}
                    
                    
                                                {/* Course Difficulty Level */}
                                                {courseInfo.level && (
                                                <span>
                                                    <FontAwesomeIcon icon={faSignal} />
                                                    {courseInfo.level}
                                                </span>
                                                )}
                                            </div>
                    
                                            <div className="checkout-course-meta my-1 justify-content-between">
                    
                                                {/* Material Availability */}
                                                <span>
                                                {hasMaterials 
                                                    ? <>
                                                        <FontAwesomeIcon icon={faFileCircleCheck} className="text-success" /> Materials
                                                        </>
                                                    : <>
                                                        <FontAwesomeIcon icon={faFileCircleXmark} className="text-danger" /> No Materials
                                                        </>
                                                        }
                                            </span>
                    
                    
                                                {/* Course Formate */}
                                                {courseInfo.courseFormate && (
                                                <span>
                                                    <FontAwesomeIcon icon={faDiagramProject} />
                                                    {courseInfo.courseFormate}
                                                </span>
                                                )}
                    
                                            </div>
                    
                                            </div>
                                        </div>

                                    </div>


                                    {/* Free Course Notice */}

                                    <div className="free-course-notice">

                                        <div className="free-notice-icon">
                                            <FontAwesomeIcon icon={faGift} />
                                        </div>

                                        <div>
                                            <h4>This is a Free Course!</h4>

                                            <p>
                                                You will be enrolled immediately with full access to this course at no cost.
                                            </p>
                                        </div>

                                    </div>


                                    {/* Your Enrollment */}

                                    <div className="checkout-section-card">

                                        <div className="checkout-section-heading">

                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faGraduationCap} />
                                            </span>

                                            <h4>Your Enrollment</h4>

                                        </div>

                                        <div className="enrollment-price-body">

                                            <div className="enrollment-price-row">
                                                <span>Course Price</span>
                                                <strong>₹0</strong>
                                            </div>

                                            <div className="enrollment-price-total">
                                                <strong>Total Payable</strong>
                                                <strong>₹0</strong>
                                            </div>

                                        </div>

                                    </div>


                                    {/* Actions */}

                                    <div className="checkout-actions">

                                        <button
                                            type="button"
                                            className="checkout-back-btn"
                                            onClick={handleBack}
                                            disabled={enrolling}
                                        >
                                            <FontAwesomeIcon icon={faArrowLeft} />
                                            Back
                                        </button>

                                        <button
                                            type="button"
                                            className="checkout-primary-btn"
                                            onClick={handleConfirmEnrollment}
                                            disabled={enrolling}
                                        >
                                            {enrolling ? (
                                                <>
                                                    <span className="spinner-border spinner-border-sm" />
                                                    Enrolling...
                                                </>
                                            ) : (
                                                <>
                                                    <FontAwesomeIcon icon={faGraduationCap} />
                                                    Confirm & Enroll
                                                </>
                                            )}
                                        </button>

                                    </div>

                                </div>

                            </div>{/* RIGHT COLUMN */}

                            <div className="col-lg-4">

                                <div className="checkout-sidebar">

                                    <div className="checkout-sidebar-card">

                                        <div className="sidebar-card-heading">

                                            <span className="section-icon">
                                                <FontAwesomeIcon icon={faShieldHalved} />
                                            </span>

                                            <h4>What Happens Next?</h4>

                                        </div>

                                        <div className="secure-enrollment-body">

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                You'll be enrolled instantly
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Get full course access
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Start learning right away
                                            </div>

                                            <div>
                                                <FontAwesomeIcon icon={faCircleCheck} />
                                                Access your study materials
                                            </div>

                                        </div>

                                    </div>

                                </div>

                            </div>

                        </div>

                    </div>
                </section></div>

            <FooterUi />
        </>
    );
};

export default FreeCourseEnrollStep2;