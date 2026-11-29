import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";

import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";

import { apiUrl } from "../../Common/http";
import { PUBLIC_ROUTES } from "../../../constants/nevigation/routes";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faAngleRight,
  faArrowLeft,
  faBookOpen,
  faCartShopping,
  faCheck,
  faCircleCheck,
  faGift,
  faGraduationCap,
  faInfoCircle,
  faLock,
  faShieldHalved,
  faUser,
  faVideo,
  faFileLines,
  faSignal,
  faBook,
  faFileCircleCheck,
  faFileCircleXmark,
  faCirclePlay,
  faDiagramProject,
} from "@fortawesome/free-solid-svg-icons";


const FreeCourseEnrollStep1 = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);

  /*
  |--------------------------------------------------------------------------
  | Language helpers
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
      console.error("Free checkout course error:", error);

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

        level: course.difficulty_level || null,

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

  const handleBackToCourse = () => {
    navigate(-1);
  };

  const handleContinue = () => {
    if (!course || !courseInfo) return;

    if (courseInfo.price !== 0) {
      toast.error(
        "This is not a free course. Please use the paid checkout."
      );
      return;
    }

    navigate(
      PUBLIC_ROUTES.FREE_CHECKOUT_2.replace(":id", id)
    );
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

          <h5 className="mt-3">Loading Checkout...</h5>

          <small className="text-muted">
            Please wait while we fetch course information.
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
            onClick={handleBackToCourse}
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

  const isFreeCourse = courseInfo.price === 0;

  /*
  |--------------------------------------------------------------------------
  | Main UI
  |--------------------------------------------------------------------------
  */

  return (
    <>
      <HeaderUi />

      <div className="free-checkout-page">

        {/* =====================================================
            CHECKOUT BANNER
        ===================================================== */}

        <section className="free-checkout-banner">
          <div className="container bg-blur">

            <div className="checkout-banner-content">
                <div className="checkout-banner-icon">
                  <FontAwesomeIcon icon={faCartShopping} />
                </div>

              <div>
                <h2>Checkout</h2>

                <div className="checkout-breadcrumbs">

                  <Link to="/">Home</Link>

                  <FontAwesomeIcon icon={faAngleRight} />

                  <Link to="/courses">Courses</Link>

                  <FontAwesomeIcon icon={faAngleRight} />

                  <span className="breadcrumb-course-title text-light  text-capitalize">
                    {courseInfo.title}
                  </span>

                  <FontAwesomeIcon icon={faAngleRight}/>

                  <span className="text-light">Checkout</span>

                </div>
              </div>

            </div>

          </div>
        </section>


        {/* =====================================================
            CHECKOUT CONTENT
        ===================================================== */}

        <section className="free-checkout-content">
          <div className="container">

            <div className="row g-4">

              {/* =================================================
                  LEFT COLUMN
              ================================================= */}

              <div className="col-lg-8">

                <div className="free-checkout-main-card">

                  {/* ---------------- STEP INDICATOR ---------------- */}

                  <div className="checkout-stepper">

                    <div className="checkout-step active">

                      <div className="step-circle">1</div>

                      <span>Checkout</span>

                    </div>

                    <div className="step-line" />

                    <div className="checkout-step">

                      <div className="step-circle">2</div>

                      <span>Confirmation</span>

                    </div>

                    <div className="step-line" />

                    <div className="checkout-step">

                      <div className="step-circle">3</div>

                      <span>Enrolled</span>

                    </div>

                  </div>


                  {/* =================================================
                      COURSE DETAILS
                  ================================================= */}

                  <div className="checkout-section-card">

                    <div className="checkout-section-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faBookOpen} />
                      </span>

                      <h4>Course Details</h4>

                    </div>

                    <div className="checkout-course-details">

                      {/* Course Image */}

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


                      {/* Course Information */}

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


                  {/* =================================================
                      ENROLLMENT DETAILS
                  ================================================= */}

                  <div className="checkout-section-card">

                    <div className="checkout-section-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faUser} />
                      </span>

                      <h4>Enrollment Details</h4>

                    </div>


                    {/* Free Course Notice */}

                    <div className="free-course-notice">

                      <div className="free-notice-icon">
                        <FontAwesomeIcon icon={faGift} />
                      </div>

                      <div>
                        <h4>This is a Free Course!</h4>

                        <p>
                          You can enroll in this course at no cost
                          and get full access immediately.
                        </p>
                      </div>

                    </div>


                    {/* Benefits */}

                    <div className="checkout-benefits">

                      <div className="benefits-heading">

                        <FontAwesomeIcon icon={faInfoCircle} />

                        <h5>What You'll Get</h5>

                      </div>

                      <ul>

                        <li>
                          <FontAwesomeIcon icon={faCheck} />
                          Full course access
                        </li>

                        <li>
                          <FontAwesomeIcon icon={faCheck} />
                          All published lessons and study materials
                        </li>

                        <li>
                          <FontAwesomeIcon icon={faCheck} />
                          Learn at your own pace
                        </li>

                      </ul>

                    </div>

                  </div>


                  {/* =================================================
                      FOOTER BUTTONS
                  ================================================= */}

                  <div className="checkout-actions">

                    <button
                      type="button"
                      className="checkout-back-btn"
                      onClick={handleBackToCourse}
                    >
                      <FontAwesomeIcon icon={faArrowLeft} />

                      Back to Course
                    </button>


                    <button
                      type="button"
                      className="checkout-primary-btn"
                      onClick={handleContinue}
                      disabled={!isFreeCourse}
                    >
                      <FontAwesomeIcon icon={faGraduationCap} />

                      Enroll for Free
                    </button>

                  </div>

                </div>

              </div>


              {/* =================================================
                  RIGHT COLUMN
              ================================================= */}

              <div className="col-lg-4">

                <div className="checkout-sidebar">

                  {/* ---------------- ORDER SUMMARY ---------------- */}

                  <div className="checkout-sidebar-card">

                    <div className="sidebar-card-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faCartShopping} />
                      </span>

                      <h4>Order Summary</h4>

                    </div>

                    <div className="order-summary-body">

                      <div className="order-summary-row">

                        <span>Course</span>

                        <strong>{courseInfo.title}</strong>

                      </div>

                      <div className="order-summary-row">

                        <span>Price</span>

                        <strong className="free-price">
                          ₹{courseInfo.price.toFixed(2)} (Free)
                        </strong>

                      </div>

                      <div className="order-summary-total">

                        <strong>Total Payable</strong>

                        <strong>₹0</strong>

                      </div>

                    </div>

                  </div>


                  {/* ---------------- SECURE ENROLLMENT ---------------- */}

                  <div className="checkout-sidebar-card">

                    <div className="sidebar-card-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faShieldHalved} />
                      </span>

                      <h4>Secure & Hassle-Free</h4>

                    </div>

                    <div className="secure-enrollment-body">

                      <div>
                        <FontAwesomeIcon icon={faCircleCheck} />
                        No payment required
                      </div>

                      <div>
                        <FontAwesomeIcon icon={faCircleCheck} />
                        Instant enrollment
                      </div>

                      <div>
                        <FontAwesomeIcon icon={faCircleCheck} />
                        Full course access
                      </div>

                      <div>
                        <FontAwesomeIcon icon={faCircleCheck} />
                        100% free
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
    </>
  );
};

export default FreeCourseEnrollStep1;