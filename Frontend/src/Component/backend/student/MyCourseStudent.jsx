import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
    faBookOpen,
    faFileLines,
    faGraduationCap,
    faPlay,
    faSearch,
    faBook,
    faArrowRight,
    faVideo,
    faVideoCamera,
    faCirclePlay,
} from "@fortawesome/free-solid-svg-icons";
import { apiUrl, token } from "../../Common/http";
import { PUBLIC_ROUTES } from "../../../constants/nevigation/routes";

const MyCourseStudent = () => {

    const navigate = useNavigate();
    const { i18n } = useTranslation();

    const [courses, setCourses] = useState([]);
    const [search, setSearch] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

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
    | Fetch Enrolled Courses
    |--------------------------------------------------------------------------
    */

    useEffect(() => {

        const fetchMyCourses = async () => {

            try {

                setLoading(true);
                setError(false);

                if (!token()) {
                    throw new Error("Please log in to view your courses.");
                }

                const res = await fetch(
                    `${apiUrl}my-course-list`,
                    {
                        method: "GET",
                        headers: {
                            Accept: "application/json",
                            Authorization: `Bearer ${token()}`,
                        },
                    }
                );

                const result = await res.json();

                if (!res.ok || !result.status) {
                    throw new Error(
                        result.message || "Unable to fetch your courses."
                    );
                }

                setCourses(
                    Array.isArray(result.enrollments)
                        ? result.enrollments
                        : []
                );

            } catch (error) {

                console.error("My courses error:", error);

                setError(true);

                toast.error(
                    error.message || "Failed to load enrolled courses."
                );

            } finally {

                setLoading(false);

            }
        };

        fetchMyCourses();

    }, []);

    /*
    |--------------------------------------------------------------------------
    | Search Courses
    |--------------------------------------------------------------------------
    */

    const filteredCourses = useMemo(() => {

        const searchValue = search.trim().toLowerCase();

        if (!searchValue) return courses;

        return courses.filter((item) => {

            const title = getLocalizedValue(item.course?.title);

            return title.toLowerCase().includes(searchValue);

        });

    }, [courses, search, i18n.language]);

    /*
    |--------------------------------------------------------------------------
    | Continue Learning
    |--------------------------------------------------------------------------
    */

    const handleContinueLearning = async (courseId) => {
        try {
            const response = await fetch(
                `${apiUrl}my-course-list/${courseId}`,
                {
                    headers: {
                        Accept: "application/json",
                        Authorization: `Bearer ${token()}`,
                    },
                }
            );

            const result = await response.json();

            if (!response.ok || !result.status) {
                throw new Error(
                    result.message || "Unable to load course."
                );
            }

            const modules = result.course?.modules || [];

            const firstLesson = modules
                .flatMap((module) => module.lessons || [])
                .find((lesson) => lesson.status === "published");

            if (!firstLesson) {
                toast.info("No published lessons are available yet.");
                return;
            }

            
            navigate(PUBLIC_ROUTES.LESSSON_PLAYER
                .replace(":courseId", courseId)
                .replace(":lessonId", firstLesson.id), {
                state: {
                    returnTo: "admin/course/my-course-list",
                },
            });

        } catch (error) {
            console.error("Continue learning error:", error);
            toast.error(error.message || "Unable to open course.");
        }
    };
    /*
    |--------------------------------------------------------------------------
    | Loading State
    |--------------------------------------------------------------------------
    */


  if (loading) {
    return (
      <>

        <div className="free-checkout-loading">
          <div className="spinner-border text-primary" />

          <h5 className="mt-3">Loading Courses...</h5>

          <small className="text-muted">
            Please wait while fetching enrolled courses.
          </small>
        </div>

      </>
    );
  }


    /*
    |--------------------------------------------------------------------------
    | Error State
    |--------------------------------------------------------------------------
    */

    if (error) {
        return (
            <div className="my-courses-empty">

                <FontAwesomeIcon icon={faBook} />

                <h4>Unable to Load Courses</h4>

                <p>Something went wrong while fetching your enrolled courses.</p>

                <button
                    type="button"
                    onClick={() => window.location.reload()}
                >
                    Try Again
                </button>

            </div>
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Main UI
    |--------------------------------------------------------------------------
    */

    return (
        <div className="my-courses-page">

            {/* Page Heading */}

            <div className="my-courses-heading">

                <div>
                    <h2>My Courses</h2>

                    <p>
                        Your enrolled courses in one place.
                        <br />
                        Continue learning and access your lessons.
                    </p>
                </div>

                <div className="my-courses-heading-icon">
                    <FontAwesomeIcon icon={faGraduationCap} />
                </div>

            </div>


            {/* Course Toolbar */}

            <div className="my-courses-toolbar">

                <div className="my-courses-count">

                    <FontAwesomeIcon icon={faGraduationCap} />

                    <span className="text-light">Enrolled Courses</span>

                    <strong>{courses.length}</strong>

                </div>


                <div className="my-courses-search">

                    <FontAwesomeIcon icon={faSearch} />

                    <input
                        type="text"
                        placeholder="Search your courses..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />

                </div>

            </div>


            {/* Empty State */}

            {filteredCourses.length === 0 && (

                <div className="my-courses-empty">

                    <FontAwesomeIcon icon={faBookOpen} />

                    <h4>
                        {search
                            ? "No Matching Courses"
                            : "No Enrolled Courses Yet"}
                    </h4>

                    <p>
                        {search
                            ? "Try searching with another course title."
                            : "Explore our courses and start your learning journey."}
                    </p>

                </div>

            )}


            {/* Course Cards */}

            {filteredCourses.length > 0 && (

                <div className="my-courses-grid">

                    {filteredCourses.map((item) => {

                        const course = item.course;

                        if (!course) return null;

                        const title = getLocalizedValue(course.title);

                        const description = getLocalizedValue(
                            course.description
                        );

                        return (

                            <div
                                className="my-course-card border-1"
                                key={item.enrollment.id}
                            >

                                {/* Thumbnail */}

                                <div className="my-course-image">

                                    <img
                                        src={
                                            course.thumbnail ||
                                            "/default-course.png"
                                        }
                                        alt={title}
                                    />

                                    <span className="my-course-play-icon">
                                        <FontAwesomeIcon icon={faPlay} />
                                    </span>

                                </div>


                                {/* Course Information */}

                                <div className="my-course-content">

                                    <h3 className="text-capitalize">{title}</h3>

                                    {description && (
                                        <p className="my-course-description">
                                            {description}
                                        </p>
                                    )}


                                    {/* Course Metadata */}

                                    <div className="my-course-meta justify-content-between">

                                        <span>
                                            <FontAwesomeIcon icon={faCirclePlay} />

                                            {course.lessons_count ?? 0} Lessons
                                        </span>

                                        <span>
                                            <FontAwesomeIcon icon={faFileLines} />

                                            {course.materials_count ?? 0} Materials
                                        </span>

                                    </div>


                                    {/* Continue Learning */}

                                    <button
                                        type="button"
                                        className="my-course-continue-btn"
                                        onClick={() =>
                                            handleContinueLearning(course.id)
                                        }
                                    >
                                        <FontAwesomeIcon icon={faPlay} />

                                        Continue Learning

                                        <FontAwesomeIcon
                                            icon={faArrowRight}
                                            className="continue-arrow"
                                        />

                                    </button>

                                </div>

                            </div>

                        );

                    })}

                </div>

            )}

        </div>
    );
};

export default MyCourseStudent;