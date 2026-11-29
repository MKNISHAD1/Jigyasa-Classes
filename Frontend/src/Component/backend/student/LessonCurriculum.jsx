import React, { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faChevronDown,
    faChevronRight,
    faCirclePlay,
    faLock,
    faClock,
    faBookOpen,
} from "@fortawesome/free-solid-svg-icons";

const getTitle = (value, language) => {
    if (!value) return "";
    if (typeof value === "string") return value;

    return value[language] || value.en || "";
};

const formatDuration = (seconds) => {
    const totalSeconds = Number(seconds || 0);

    if (totalSeconds <= 0) return "0 min";

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (hours > 0) {
        return minutes > 0
            ? `${hours}h ${minutes}m`
            : `${hours}h`;
    }

    return `${minutes} min`;
};

const formatLessonDuration = (seconds) => {
    const totalSeconds = Number(seconds || 0);

    if (totalSeconds <= 0) return "0:00";

    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;

    return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
};

const LessonCurriculum = ({
    modules = [],
    currentLessonId,
    onSelectLesson,
    language = "en",
    isEnrolled,
}) => {

    // Only show modules containing available lessons
    const visibleModules = useMemo(() => {
        return modules.filter((module) => {
            return Array.isArray(module.lessons) &&
                module.lessons.length > 0;
        });
    }, [modules]);

    const [expandedModules, setExpandedModules] = useState(
        visibleModules.length
            ? [String(visibleModules[0].id)]
            : []
    );

    // Course curriculum statistics
    const curriculumStats = useMemo(() => {
        const totalLessons = visibleModules.reduce(
            (total, module) => total + (module.lessons?.length || 0),
            0
        );

        const totalDuration = visibleModules.reduce(
            (total, module) => {
                return total + (module.lessons || []).reduce(
                    (duration, lesson) =>
                        duration + Number(lesson.duration || 0),
                    0
                );
            },
            0
        );

        return {
            modules: visibleModules.length,
            lessons: totalLessons,
            duration: totalDuration,
        };
    }, [visibleModules]);

    const toggleModule = (id) => {
        setExpandedModules((previous) =>
            previous.includes(String(id))
                ? previous.filter((item) => item !== String(id))
                : [...previous, String(id)]
        );
    };

    return (
        <div className="student-curriculum">

            {/* Curriculum overview */}
            <div className="student-curriculum-heading">
                <div>
                    <h4 className="mb-2">Course Content</h4>
                    <p className="mb-2">
                        <span>
                            <FontAwesomeIcon icon={faBookOpen} />
                            {" "}{curriculumStats.modules} Modules
                        </span>

                        <span>·</span>

                        <span>
                            {curriculumStats.lessons} Lessons
                        </span>

                        <span>·</span>

                        <span>
                            <FontAwesomeIcon icon={faClock} />
                            {" "}{formatDuration(curriculumStats.duration)}
                        </span>
                    </p>
                </div>
            </div>

            {visibleModules.length === 0 ? (
                <p className="text-muted p-3">
                    No lessons are available yet.
                </p>
            ) : (
                visibleModules.map((module, index) => {

                    const expanded = expandedModules.includes(
                        String(module.id)
                    );

                    const lessons = module.lessons || [];

                    const moduleDuration = lessons.reduce(
                        (total, lesson) =>
                            total + Number(lesson.duration || 0),
                        0
                    );

                    const lockedLessonsCount = !isEnrolled
                        ? Math.max(
                            0,
                            Number(module.lessons_count || 0) - lessons.length
                        )
                        : 0;

                    return (
                        <div className="student-module" key={module.id}>

                            {/* Module heading */}
                            <button
                                type="button"
                                className="student-module-heading"
                                onClick={() => toggleModule(module.id)}
                            >
                                <span className="student-module-title">
                                    <FontAwesomeIcon
                                        icon={
                                            expanded
                                                ? faChevronDown
                                                : faChevronRight
                                        }
                                    />

                                    <strong>
                                        {index + 1}.{" "}
                                        {getTitle(module.title, language)}
                                    </strong>
                                </span>

                                <span className="student-module-meta">
                                    <small>
                                        {lessons.length +
                                            lockedLessonsCount} Lessons
                                    </small>

                                    <small>
                                        <FontAwesomeIcon icon={faClock} />
                                        {" "}{formatDuration(moduleDuration)}
                                    </small>
                                </span>
                            </button>

                            {/* Module lessons */}
                            {expanded && (
                                <div className="student-module-lessons">

                                    {lessons.map((lesson) => {
                                        const active =
                                            String(lesson.id) ===
                                            String(currentLessonId);

                                        return (
                                            <button
                                                key={lesson.id}
                                                type="button"
                                                className={`student-curriculum-lesson ${
                                                    active ? "active" : ""
                                                }`}
                                                onClick={() =>
                                                    onSelectLesson(lesson)
                                                }
                                            >
                                                <span className="curriculum-lesson-icon">
                                                    <FontAwesomeIcon
                                                        icon={faCirclePlay}
                                                    />
                                                </span>

                                                <span className="curriculum-lesson-info">
                                                    <strong>
                                                        {getTitle(
                                                            lesson.title,
                                                            language
                                                        )}
                                                    </strong>

                                                    <small>
                                                        {formatLessonDuration(
                                                            lesson.duration
                                                        )}

                                                        {!isEnrolled &&
                                                            lesson.is_free_preview &&
                                                            " · Preview"}
                                                    </small>
                                                </span>
                                            </button>
                                        );
                                    })}

                                    {/* Locked lessons */}
                                    {lockedLessonsCount > 0 && (
                                        <div className="student-locked-lessons">
                                            <FontAwesomeIcon icon={faLock} />

                                            <span>
                                                {lockedLessonsCount} more
                                                locked lessons
                                            </span>
                                        </div>
                                    )}

                                </div>
                            )}
                        </div>
                    );
                })
            )}
        </div>
    );
};

export default LessonCurriculum;