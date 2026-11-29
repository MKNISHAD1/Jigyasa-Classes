import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faDownload,
    faEye,
    faFile,
    faFilePdf,
} from "@fortawesome/free-solid-svg-icons";
import { toast } from "react-toastify";
import { apiUrl, token } from "../../Common/http";

const LessonMaterials = ({
    materials = [],
    loading,
    isEnrolled,
    courseId,
    lessonId,
}) => {
    const [downloadingId, setDownloadingId] = useState(null);
    const [viewingId, setViewingId] = useState(null);

    // View material in a new tab
    const handleViewMaterial = async (material) => {
        if (!courseId || !lessonId) {
            toast.error("Course or lesson information is missing.");
            return;
        }

        const newTab = window.open("about:blank", "_blank");

        if (!newTab) {
            toast.error("Please allow pop-ups to view materials.");
            return;
        }

        setViewingId(material.id);

        try {
            const res = await fetch(
                `${apiUrl}student/courses/${courseId}/lessons/${lessonId}/materials/${material.id}/view`,
                {
                    headers: {
                        Authorization: `Bearer ${token()}`,
                        Accept: "application/json",
                    },
                }
            );

            const data = await res.json();

            if (!res.ok || !data.status || !data.download_url) {
                throw new Error(
                    data.message || "Unable to open material."
                );
            }

            newTab.location.href = data.download_url;

        } catch (error) {
            newTab.close();

            console.error("Material view error:", error);
            toast.error(error.message || "Failed to open material.");

        } finally {
            setViewingId(null);
        }
    };

    // Download material as an attachment
    const handleDownloadMaterial = async (material) => {
        if (!courseId || !lessonId) {
            toast.error("Course or lesson information is missing.");
            return;
        }

        setDownloadingId(material.id);

        try {
            const res = await fetch(
                `${apiUrl}student/courses/${courseId}/lessons/${lessonId}/materials/${material.id}/download`,
                {
                    headers: {
                        Authorization: `Bearer ${token()}`,
                        Accept: "application/octet-stream",
                    },
                }
            );

            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));

                throw new Error(
                    errorData.message || `Download failed: ${res.status}`
                );
            }

            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);

            const a = document.createElement("a");
            a.href = url;
            a.download = material.name || "lesson-material";

            document.body.appendChild(a);
            a.click();
            a.remove();

            // Revoke after the browser has had time to start the download.
            setTimeout(() => {
                window.URL.revokeObjectURL(url);
            }, 1000);

        } catch (error) {
            console.error("Student material download error:", error);
            toast.error(error.message || "Failed to download material.");

        } finally {
            setDownloadingId(null);
        }
    };

    if (!isEnrolled) {
        return (
            <div className="student-material-empty">
                <FontAwesomeIcon icon={faFile} />
                <p>Study materials are available to enrolled students.</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="student-material-empty">
                <div className="spinner-border spinner-border-sm text-primary" />
                <p>Loading study materials...</p>
            </div>
        );
    }

    if (!materials.length) {
        return (
            <div className="student-material-empty">
                <FontAwesomeIcon icon={faFile} />
                <p>No materials available for this lesson.</p>
            </div>
        );
    }

    return (
        <div className="student-material-list">
            {materials.map((material) => {
                const isPdf = material.name?.toLowerCase().endsWith(".pdf");

                return (
                    <div
                        className="student-material-item"
                        key={material.id}
                    >
                        <div className="student-material-info">
                            <FontAwesomeIcon
                                icon={isPdf ? faFilePdf : faFile}
                            />

                            <span>{material.name}</span>
                        </div>

                        <div className="d-flex gap-2">

                            {/* View */}
                            <button
                                type="button"
                                disabled={
                                    viewingId === material.id ||
                                    downloadingId === material.id
                                }
                                onClick={() => handleViewMaterial(material)}
                            >
                                {viewingId === material.id ? (
                                    <span className="spinner-border spinner-border-sm" />
                                ) : (
                                    <>
                                        <FontAwesomeIcon icon={faEye} />
                                        {" "}View
                                    </>
                                )}
                            </button>

                            {/* Download */}
                            <button
                                type="button"
                                disabled={
                                    downloadingId === material.id ||
                                    viewingId === material.id
                                }
                                onClick={() => handleDownloadMaterial(material)}
                            >
                                {downloadingId === material.id ? (
                                    <>
                                    
                                    <span className="spinner-border spinner-border-sm text-success" /> Download
                                    </>
                                ) : (
                                    <>
                                        <FontAwesomeIcon
                                            icon={faDownload}
                                            className="text-success"
                                        />
                                        <span className="text-success">
                                            {" "}Download
                                        </span>
                                    </>
                                )}
                            </button>

                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default LessonMaterials;