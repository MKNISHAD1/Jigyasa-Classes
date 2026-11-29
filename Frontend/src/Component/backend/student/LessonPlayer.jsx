import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Link,
    useLocation,
    useNavigate,
    useParams,
} from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faArrowLeft,
    faBars,
    faBookOpen,
    faChevronLeft,
    faChevronRight,
    faFileLines,
} from "@fortawesome/free-solid-svg-icons";
import { toast } from "react-toastify";

import HLSVideoPlayer from "./HLSVideoPlayer";
import LessonMaterials from "./LessonMaterials";
import LessonCurriculum from "./LessonCurriculum";
import { apiUrl, token } from "../../Common/http";
import HeaderUi from "../../Common/CommonUI/HeaderUi";
import FooterUi from "../../Common/CommonUI/FooterUi";
import { COURSE_ROUTES } from "../../../constants/nevigation/routes";

// CHANGE THIS to the actual publicCourseView route in your Laravel routes.
const PUBLIC_COURSE_VIEW_URL = (courseId) =>
    `${apiUrl}Course-View/${courseId}`;

const STUDENT_COURSE_URL = (courseId) =>
    `${apiUrl}my-course-list/${courseId}`;

const LESSON_URL = (courseId, lessonId) =>
    `${apiUrl}student/courses/${courseId}/lessons/${lessonId}`;

const PLAY_URL = (courseId, lessonId) =>
    `${LESSON_URL(courseId, lessonId)}/play`;

const MATERIALS_URL = (courseId, lessonId) =>
    `${LESSON_URL(courseId, lessonId)}/materials`;

const getTitle = (value, language = "en") => {
    if (!value) return "";
    if (typeof value === "string") return value;

    return value[language] || value.en || Object.values(value)[0] || "";
};

const getAllLessons = (modules = []) =>
    modules.flatMap((module) =>
        (module.lessons || []).map((lesson) => ({
            ...lesson,
            module: {
                id: module.id,
                title: module.title,
            },
        }))
    );

const LessonPlayer = () => {
    const { courseId, lessonId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { i18n } = useTranslation();

    const [course, setCourse] = useState(null);
    const [modules, setModules] = useState([]);
    const [currentLesson, setCurrentLesson] = useState(null);
    const [materials, setMaterials] = useState([]);

    const [isEnrolled, setIsEnrolled] = useState(false);
    const [loadingCourse, setLoadingCourse] = useState(true);
    const [loadingLesson, setLoadingLesson] = useState(true);
    const [loadingMaterials, setLoadingMaterials] = useState(false);

    const [lessonError, setLessonError] = useState("");
    const [showCurriculum, setShowCurriculum] = useState(false);
    const [activeTab, setActiveTab] = useState("materials");

    const allLessons = useMemo(
        () => getAllLessons(modules),
        [modules]
    );

    const currentIndex = allLessons.findIndex(
        (lesson) => String(lesson.id) === String(lessonId)
    );

    const previousLesson = currentIndex > 0
        ? allLessons[currentIndex - 1]
        : null;

    const nextLesson = currentIndex >= 0 &&
        currentIndex < allLessons.length - 1
        ? allLessons[currentIndex + 1]
        : null;

    /*
    |--------------------------------------------------------------------------
    | Load course curriculum
    |--------------------------------------------------------------------------
    */

    const fetchCourse = useCallback(async () => {
        setLoadingCourse(true);

        try {
            let courseData = null;
            let enrolled = false;

            // First try the protected enrolled-course endpoint.
            if (token()) {
                try {
                    const response = await fetch(
                        STUDENT_COURSE_URL(courseId),
                        {
                            headers: {
                                Accept: "application/json",
                                Authorization: `Bearer ${token()}`,
                            },
                        }
                    );

                    const result = await response.json();

                    if (response.ok && result.status && result.course) {
                        courseData = result.course;
                        enrolled = true;
                    }
                } catch (error) {
                    console.warn(
                        "Could not load enrolled course. Checking public access.",
                        error
                    );
                }
            }

            // If not enrolled, load the public preview curriculum.
            if (!courseData) {
                const response = await fetch(
                    PUBLIC_COURSE_VIEW_URL(courseId),
                    {
                        headers: {
                            Accept: "application/json",
                        },
                    }
                );

                const result = await response.json();

                if (!response.ok || !result.status || !result.course) {
                    throw new Error(
                        result.message || "Unable to load course curriculum."
                    );
                }

                courseData = result.course;
            }

            setCourse(courseData);
            setModules(courseData.modules || []);
            setIsEnrolled(enrolled);

        } catch (error) {
            console.error("Course loading error:", error);
            setCourse(null);
            setModules([]);
            toast.error(error.message || "Unable to load course.");

        } finally {
            setLoadingCourse(false);
        }
    }, [courseId]);

    useEffect(() => {
        fetchCourse();
    }, [fetchCourse]);

    /*
    |--------------------------------------------------------------------------
    | Load selected lesson
    |--------------------------------------------------------------------------
    */

    const fetchLesson = useCallback(async () => {
        setLoadingLesson(true);
        setLessonError("");
        setCurrentLesson(null);
        setMaterials([]);

        try {
            const response = await fetch(
                LESSON_URL(courseId, lessonId),
                {
                    headers: {
                        Accept: "application/json",
                        ...(token()
                            ? { Authorization: `Bearer ${token()}` }
                            : {}),
                    },
                }
            );

            const result = await response.json();

            if (!response.ok || !result.status || !result.lesson) {
                throw new Error(
                    result.message || "Unable to access this lesson."
                );
            }

            setCurrentLesson(result.lesson);

        } catch (error) {
            console.error("Lesson loading error:", error);
            setLessonError(error.message || "Unable to load lesson.");

        } finally {
            setLoadingLesson(false);
        }
    }, [courseId, lessonId]);

    useEffect(() => {
        if (!loadingCourse && course) {
            fetchLesson();
        }
    }, [loadingCourse, course, fetchLesson]);

    /*
    |--------------------------------------------------------------------------
    | Get signed HLS URL
    |--------------------------------------------------------------------------
    */
    const getHlsUrl = useCallback(async () => {
        const response = await fetch(
            PLAY_URL(courseId, lessonId),
            {
                headers: {
                    Accept: "application/json",
                    ...(token()
                        ? { Authorization: `Bearer ${token()}` }
                        : {}),
                },
            }
        );

        const result = await response.json();

        if (!response.ok || !result.status || !result.url) {
            throw new Error(
                result.message || "Unable to retrieve video playback URL."
            );
        }

        return {
            url: result.url,
            expires_in: result.expires_in,
        };
    }, [courseId, lessonId]);

    /*
    |--------------------------------------------------------------------------
    | Load materials - enrolled students only
    |--------------------------------------------------------------------------
    */

    const fetchMaterials = useCallback(async () => {
        if (!isEnrolled || !currentLesson?.has_materials) {
            setMaterials([]);
            return;
        }

        setLoadingMaterials(true);

        try {
            const response = await fetch(
                MATERIALS_URL(courseId, lessonId),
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
                    result.message || "Unable to load materials."
                );
            }

            setMaterials(result.materials || []);

        } catch (error) {
            console.error("Material loading error:", error);
            setMaterials([]);
            toast.error(error.message || "Unable to load materials.");

        } finally {
            setLoadingMaterials(false);
        }
    }, [courseId, lessonId, isEnrolled, currentLesson]);

    useEffect(() => {
        if (currentLesson) {
            fetchMaterials();
        }
    }, [currentLesson, fetchMaterials]);

    /*
    |--------------------------------------------------------------------------
    | Lesson navigation
    |--------------------------------------------------------------------------
    */

    const openLesson = (lesson) => {
        if (!lesson) return;

        navigate(
            `/course/${courseId}/lesson-player/${lesson.id}`,
            {
                replace: false,
                state: location.state,
            }
        );

        setShowCurriculum(false);
    };

    /*
    |--------------------------------------------------------------------------
    | Back navigation
    |--------------------------------------------------------------------------
    */

    const handleReturn = () => {
        const returnTo = location.state?.returnTo;

        // Return to the page from which the student opened the lesson
        if (
            typeof returnTo === "string" &&
            returnTo.startsWith("/") &&
            !returnTo.includes("[object Object]")
        ) {
            navigate(returnTo);
            return;
        }

        // Enrolled student fallback
        if (isEnrolled) {
            const myCoursesPath = COURSE_ROUTES.MY_COURSE_LIST;

            navigate(
                myCoursesPath.startsWith("/")
                    ? myCoursesPath
                    : `/${myCoursesPath}`
            );
            return;
        }

        // Public course fallback
        navigate(`/courseview/${courseId}/${course.title?.en}`);
    };

    /*
    |--------------------------------------------------------------------------
    | Loading / error states
    |--------------------------------------------------------------------------
    */

    if (loadingCourse || loadingLesson) {
        return (
            <div className="student-player-state">
                <div className="spinner-border text-primary" />
                <h5>Preparing your lesson...</h5>
                <p>Please wait while we load your course.</p>
            </div>
        );
    }

    if (!course || lessonError || !currentLesson) {
        return (
            <div className="student-player-state">
                <FontAwesomeIcon icon={faBookOpen} />
                <h4>Unable to open this lesson</h4>
                <p>{lessonError || "The requested course could not be loaded."}</p>

                <button className="btn btn-primary" onClick={fetchLesson}>
                    Try Again
                </button>

                <button
                    className="btn btn-outline-secondary ms-2"
                    onClick={handleReturn}
                >
                    Return
                </button>
            </div>
        );
    }

    const courseTitle = getTitle(course.title, i18n.language);
    const lessonTitle = getTitle(currentLesson.title, i18n.language);

    return (

        <>
            <HeaderUi />

            <main className="student-lesson-player">

                {/* Header */}
                <header className="student-player-header">
                    <button
                        type="button"
                        className="player-back-button"
                        onClick={handleReturn}
                    >
                        <FontAwesomeIcon icon={faArrowLeft} />
                        <span>Back</span>
                    </button>

                    <div className="player-header-course">
                        <strong className="text-capitalize">{courseTitle}</strong>
                        <small className="text-capitalize">{getTitle(currentLesson.module?.title, i18n.language)}</small>
                    </div>

                    <button
                        type="button"
                        className="player-lessons-toggle"
                        onClick={() => setShowCurriculum(true)}
                    >
                        <FontAwesomeIcon icon={faBars} />
                        <span>Lessons</span>
                    </button>
                </header>

                {/* Main layout */}
                <div className="student-player-layout">

                    <section className="student-player-main">

                        {/* Video */}
                        <div className="student-video-wrapper">
                            {currentLesson.status === "published" ? (
                                <HLSVideoPlayer
                                    key={`${courseId}-${lessonId}`}
                                    getUrl={getHlsUrl}
                                />
                            ) : (
                                <div className="student-video-unavailable">
                                    This lesson is not available.
                                </div>
                            )}
                        </div>

                        {/* Lesson information */}
                        <div className="student-lesson-information">

                            <div className="student-lesson-heading">
                                <div>
                                    <span className="student-lesson-label">
                                        {getTitle(currentLesson.module?.title, i18n.language)}
                                    </span>

                                    <h2>{lessonTitle}</h2>
                                </div>

                                <span className="student-lesson-duration">
                                    {Math.floor((currentLesson.duration || 0) / 60)} min
                                </span>
                            </div>

                            {/* Previous / Next */}
                            <div className="student-lesson-navigation">
                                <button
                                    type="button"
                                    disabled={!previousLesson}
                                    onClick={() => openLesson(previousLesson)}
                                >
                                    <FontAwesomeIcon icon={faChevronLeft} />
                                    Previous
                                </button>

                                <button
                                    type="button"
                                    disabled={!nextLesson}
                                    onClick={() => openLesson(nextLesson)}
                                >
                                    Next
                                    <FontAwesomeIcon icon={faChevronRight} />
                                </button>
                            </div>

                            {/* Tabs */}
                            <div className="student-lesson-tabs">
                                <button
                                    className={activeTab === "materials" ? "active" : ""}
                                    onClick={() => setActiveTab("materials")}
                                >
                                    <FontAwesomeIcon icon={faFileLines} />
                                    Materials
                                </button>

                                <button
                                    className={activeTab === "description" ? "active" : ""}
                                    onClick={() => setActiveTab("description")}
                                >
                                    <FontAwesomeIcon icon={faBookOpen} />
                                    Description
                                </button>
                            </div>

                            <div className="student-lesson-tab-content">
                                {activeTab === "materials" && (
                                    <LessonMaterials
                                        materials={materials}
                                        loading={loadingMaterials}
                                        isEnrolled={isEnrolled}
                                        courseId={courseId}
                                        lessonId={currentLesson?.id}
                                    />
                                )}

                                {activeTab === "description" && (
                                    <div className="student-lesson-description">
                                        {getTitle(
                                            currentLesson.description,
                                            i18n.language
                                        ) || "No description available."}
                                    </div>
                                )}
                            </div>

                        </div>
                    </section>

                    {/* Desktop curriculum */}
                    <aside className="student-player-sidebar">
                        <LessonCurriculum
                            modules={modules}
                            currentLessonId={lessonId}
                            onSelectLesson={openLesson}
                            language={i18n.language}
                            isEnrolled={isEnrolled}
                        />
                    </aside>
                </div>

                {/* Mobile curriculum drawer */}
                {showCurriculum && (
                    <div
                        className="student-curriculum-overlay"
                        onClick={() => setShowCurriculum(false)}
                    >
                        <div
                            className="student-curriculum-drawer"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <div className="student-drawer-header">
                                <h5>Course Content</h5>
                                <button
                                    type="button"
                                    onClick={() => setShowCurriculum(false)}
                                >
                                    ✕
                                </button>
                            </div>

                            <LessonCurriculum
                                modules={modules}
                                currentLessonId={lessonId}
                                onSelectLesson={openLesson}
                                language={i18n.language}
                                isEnrolled={isEnrolled}
                            />
                        </div>
                    </div>
                )}

            </main>

            <FooterUi />
        </>
    );
};

export default LessonPlayer;