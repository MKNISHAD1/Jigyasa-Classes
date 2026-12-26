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
  faGraduationCap,
  faGift,
  faInfoCircle,
  faLock,
  faShieldHalved,
  faTag,
  faUser,
  faVideo,
  faFileLines,
  faSignal,
  faBook,
  faFileCircleCheck,
  faFileCircleXmark,
  faCirclePlay,
  faDiagramProject,
  faCreditCard,
} from "@fortawesome/free-solid-svg-icons";


const PaidCourseEnrollStep1 = () => {

  const { id } = useParams();
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);

  const [couponCode, setCouponCode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("razorpay");


  /*
  |--------------------------------------------------------------------------
  | Language Helpers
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

      console.error("Paid checkout course error:", error);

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


  const hasMaterials = course?.modules?.some(module =>
    module.lessons?.some(lesson => lesson.has_materials)
  );


  /*
  |--------------------------------------------------------------------------
  | Price Information
  |--------------------------------------------------------------------------
  */

  const coursePrice = courseInfo?.price ?? 0;

  // No discount until a coupon is validated by the backend.
  const discount = 0;

  const totalPayable = Math.max(
    coursePrice - discount,
    0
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
    if (!courseInfo) return;

    if (coursePrice <= 0) {
        toast.error(
            "This is a free course. Please use the free checkout."
        );
        return;
    }

    if (paymentMethod !== "razorpay") {
        toast.error("Please select Razorpay to continue.");
        return;
    }

    navigate(
        PUBLIC_ROUTES.PAID_CHECKOUT_2.replace(":id", String(id))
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


  /*
  |--------------------------------------------------------------------------
  | Validate Course Type
  |--------------------------------------------------------------------------
  */

  if (coursePrice <= 0) {

    return (
      <>
        <HeaderUi />

        <div className="free-checkout-error">

          <FontAwesomeIcon
            icon={faGift}
            className="error-icon"
          />

          <h4>This is a Free Course</h4>

          <p className="text-muted">
            This course does not require payment.
            Please use the free enrollment process.
          </p>

          <button
            className="btn btn-primary"
            onClick={() =>
              navigate(
                PUBLIC_ROUTES.FREE_CHECKOUT_1.replace(":id", id)
              )
            }
          >
            Continue to Free Checkout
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

                  <span className="breadcrumb-course-title text-light text-capitalize">
                    {courseInfo.title}
                  </span>

                  <FontAwesomeIcon icon={faAngleRight} />

                  <span className="text-light">
                    Checkout
                  </span>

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

                      <span>Payment</span>

                    </div>

                    <div className="step-line" />

                    <div className="checkout-step">

                      <div className="step-circle">3</div>

                      <span>Enrollment</span>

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

                        <h3 className="text-capitalize title-clamp">
                          {courseInfo.title}
                        </h3>

                        {courseInfo.description && (
                          <p className="description-clamp">{courseInfo.description}</p>
                        )}


                        <div className="checkout-course-meta my-2 justify-content-between">

                          {courseInfo.lessonCount !== null && (
                            <span>
                              <FontAwesomeIcon icon={faCirclePlay} />
                              {courseInfo.lessonCount} Lessons
                            </span>
                          )}

                          {courseInfo.level && (
                            <span>
                              <FontAwesomeIcon icon={faSignal} />
                              {courseInfo.level}
                            </span>
                          )}

                        </div>


                        <div className="checkout-course-meta my-1 justify-content-between">

                          <span>

                            {hasMaterials ? (

                              <>
                                <FontAwesomeIcon
                                  icon={faFileCircleCheck}
                                  className="text-success"
                                />

                                Materials
                              </>

                            ) : (

                              <>
                                <FontAwesomeIcon
                                  icon={faFileCircleXmark}
                                  className="text-danger"
                                />

                                No Materials
                              </>

                            )}

                          </span>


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
                      COURSE BENEFITS
                  ================================================= */}

                  <div className="checkout-section-card">

                    <div className="checkout-section-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faGift} />
                      </span>

                      <h4>What You'll Get</h4>

                    </div>


                    <div className="checkout-benefits">

                      <div className="benefits-heading">

                        <FontAwesomeIcon icon={faInfoCircle} />

                        <h5>Course Benefits</h5>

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
                          Access on web and mobile
                        </li>

                        <li>
                          <FontAwesomeIcon icon={faCheck} />
                          Learn at your own pace
                        </li>

                      </ul>

                    </div>

                  </div>


                  {/* =================================================
                      COUPON SECTION
                  ================================================= */}

                  <div className="checkout-section-card">

                    <div className="checkout-section-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faTag} />
                      </span>

                      <h4>Have a Coupon?</h4>

                    </div>


                    <div className="coupon-input-group">

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Enter coupon code"
                        value={couponCode}
                        onChange={(e) =>
                          setCouponCode(e.target.value.toUpperCase())
                        }
                      />

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!couponCode.trim()}
                        onClick={() =>
                          toast.info(
                            "Coupon validation will be added later."
                          )
                        }
                      >
                        Apply
                      </button>

                    </div>

                    <small className="text-muted">
                      Coupon discounts will be validated securely.
                    </small>

                  </div>


                  {/* =================================================
                      PAYMENT METHOD
                  ================================================= */}

                  <div className="checkout-section-card">

                    <div className="checkout-section-heading">

                      <span className="section-icon">
                        <FontAwesomeIcon icon={faCreditCard} />
                      </span>

                      <h4>Choose Payment Method</h4>

                    </div>


                    <label
                      className={`payment-method-option ${
                        paymentMethod === "razorpay" ? "active" : ""
                      }`}
                    >

                      <input
                        type="radio"
                        name="paymentMethod"
                        value="razorpay"
                        checked={paymentMethod === "razorpay"}
                        onChange={(e) =>
                          setPaymentMethod(e.target.value)
                        }
                      />

                      <span className="payment-method-details">

                        <strong>
                          Pay with Razorpay
                        </strong>

                        <small>
                          Recommended
                        </small>

                      </span>

                      <span className="razorpay-brand">
                        Razorpay
                      </span>

                    </label>


                    <div className="payment-method-description">

                      UPI / Credit Cards / Debit Cards /
                      Net Banking / Wallets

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
                      disabled={totalPayable <= 0}
                    >

                      <FontAwesomeIcon icon={faLock} />

                      Proceed to payment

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

                        <strong className="title-clamp">
                          {courseInfo.title}
                        </strong>

                      </div>


                      <div className="order-summary-row">

                        <span>Course Price</span>

                        <strong>
                          ₹{coursePrice.toLocaleString("en-IN")}
                        </strong>

                      </div>

                      {discount > 0 && (

                        <div className="order-summary-row">

                          <span>Discount</span>

                          <strong className="text-success">
                            - ₹{discount.toLocaleString("en-IN")}
                          </strong>

                        </div>

                      )}


                      <div className="order-summary-total">

                        <strong>Total Payable</strong>

                        <strong>
                          ₹{totalPayable.toLocaleString("en-IN")}
                        </strong>

                      </div>

                    </div>

                  </div>


                  {/* ---------------- SECURE PAYMENT ---------------- */}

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


                    <div className="payment-security-footer">

                      <strong>Razorpay</strong>

                      <span>
                        <FontAwesomeIcon icon={faLock} />
                        Secure Checkout
                      </span>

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

export default PaidCourseEnrollStep1;