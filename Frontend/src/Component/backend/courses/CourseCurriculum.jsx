import React, { useState } from 'react'
import Accordion from "react-bootstrap/Accordion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faPlayCircle,
  faClock,
  faChevronRight,
  faFileAlt,
  faLock,
} from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PUBLIC_ROUTES } from '../../../constants/nevigation/routes';

const CourseCurriculum = ({ modules = [], lessonsCount = 0, course }) => {

  const { t, i18n } = useTranslation("viewcoursepage");
  const { t:commonT } = useTranslation("common");
  const navigate = useNavigate();
  const location = useLocation();

  // oshow modules containing published lessons
  const visibleModules = modules.filter(
    module => Number(module.lessons_count || 0) > 0
  );

  // Module open and  close 
  const [activeKeys, setActiveKeys] = useState(["0"]);

  // expannd and collapse function
  const toggleExpandAll = () => {

  if (activeKeys.length === visibleModules.length) {
      setActiveKeys([]);
    } else {
      setActiveKeys(
        visibleModules.map((_, index) => index.toString())
      );
    }
};

// Duration Formatter
const formatDuration = (seconds) => {
    const totalSeconds = Number(seconds || 0);

    if (!totalSeconds) return "0 Min";

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (hours > 0) {
        return minutes > 0
            ? `${hours} ${commonT("duration.shortHour")} ${minutes} ${commonT("duration.shortMinutes")}`
            : `${hours} ${commonT("duration.shortHour")}`;
    }

    return `${minutes} ${commonT("duration.shortMinutes")}`;
};

// Lesson duraytion player style
const formatLessonDuration = (seconds) => {
    const totalSeconds = Number(seconds || 0);

    if (!totalSeconds) return "0:00";

    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;

    return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
};


  

  return (
    <div className="Course_Curriculum">
 
      <div className="Curriculum_Header">

          <div>

            <h4> {t("curriculum.title")} <span>{t("curriculum.heading")} </span></h4>

              <p>
                  {visibleModules.length} {t("curriculum.module")} • {lessonsCount} {t("hero.lessons")} • {formatDuration(course?.total_duration)}
              </p>

          </div>

        <button
            className="Expand_Button"
            onClick={toggleExpandAll}
            disabled={visibleModules.length===0}
        >

            {
                activeKeys.length === visibleModules.length  && visibleModules.length > 0
                ? `${t("curriculum.closeAll")}`
                : `${t("curriculum.expandAll")}`
            }

        </button>


      </div>


      <Accordion
        alwaysOpen
        activeKey={activeKeys}
        onSelect={(keys) => setActiveKeys(keys || [])}
      >

        {visibleModules.map((module,index) => {
          const moduleLessons = module.lessons || [] ;
          const moduleDuration = Number(module.total_duration || 0);

          //  Published lessons minus public free-preview lessons 
          const lockedLessonsCount = Math.max(
            0,Number(module.lessons_count || 0) - module.lessons.length
          );

          return (
                <Accordion.Item
                    key={module.id}
                    eventKey={index.toString()}
                >

                  <Accordion.Header>

                    <div className="Section_Header">

                      <div className="Module_Info">

                          <h4 className='Icon'>
                            <FontAwesomeIcon icon={faChevronRight}/>
                          </h4>

                          <div className="Module_Title">

                            <span className='Title'>Module {index+1} : {module.title?.[i18n.language] || module.title?.en}</span>

                            <small className="Lesson_Count">
                              {module.lessons_count} {t("hero.lessons")} • {formatDuration(moduleDuration)}
                            </small>

                          </div>


                      </div>

                    </div>

                  </Accordion.Header>

              <Accordion.Body>

                {/* Free-preview lessons */}
                {moduleLessons.map((lesson, idx) => (

                  <Link
                    key={lesson.id}
                     to={PUBLIC_ROUTES.LESSSON_PLAYER
                         .replace(":courseId", String(course.id))
                         .replace(":lessonId", String(lesson.id))}
                     state={{
                         returnTo: `/courseview/${course.id}/${course.title?.en}`,
                     }}  
                 >
                    <div
                      className="Lesson_Item"
                      key={lesson.id || idx}
                    >
                        <div className="Lesson_Left_Part">

                          <div className="Lesson_Icon">
                            <FontAwesomeIcon icon={faPlayCircle} />
                          </div>

                          <div className="Lesson_Content">

    
                            <strong className="text-dark">
                                {lesson.title?.[i18n.language] ||
                                    lesson.title?.en ||
                                    "Untitled Lesson"}
                            </strong>


                            <small>
                              Free Preview Available
                            </small>

                          </div>

                        </div>

                      <div className="Lesson_Right_Part">

                        <span className="Lesson_Duration">
                          <FontAwesomeIcon icon={faClock} />
                          {formatLessonDuration(lesson.duration)}
                        </span>

                      </div>

                    </div>
                  </Link>

                ))}

                {/* Locked lessons indicator */}
                {lockedLessonsCount > 0 && (

                  <div className="Lesson_Item Locked_Lesson">

                    <div className="Lesson_Left_Part">

                      <div className="Lesson_Icon">
                        <FontAwesomeIcon icon={faLock} />
                      </div>

                      <div className="Lesson_Content">

                        <strong>
                          {lockedLessonsCount} Locked Lessons
                        </strong>

                        <small>
                          Enroll to access the complete curriculum and lesson materials
                        </small>

                      </div>

                    </div>

                  </div>

                )}

              </Accordion.Body>

                </Accordion.Item>
          );

        })}


      </Accordion>
 
    </div>
  );
};

export default CourseCurriculum;