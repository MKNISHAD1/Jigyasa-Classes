import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

const HLSVideoPlayer = ({ getUrl }) => {
    const videoRef = useRef(null);
    const hlsRef = useRef(null);
    const refreshTimerRef = useRef(null);
    const signedUrlRef = useRef(null);

    const [loadingVideo, setLoadingVideo] = useState(true);
    const [videoError, setVideoError] = useState("");
    const [retryCount, setRetryCount] = useState(0);

    const handleRetry = () => {
        setVideoError("");
        setLoadingVideo(true);
        setRetryCount((count) => count + 1);
    };

    useEffect(() => {
        let cancelled = false;
        let startupTimer = null;

        const clearRefreshTimer = () => {
            if (refreshTimerRef.current) {
                clearTimeout(refreshTimerRef.current);
                refreshTimerRef.current = null;
            }
        };

        const failVideo = (message) => {
            if (cancelled) return;

            clearTimeout(startupTimer);
            setLoadingVideo(false);
            setVideoError(message);
        };

        startupTimer = setTimeout(() => {
            failVideo(
                "Video is taking too long to load. Please check your connection and try again."
            );
        }, 120000);

        /*
        |--------------------------------------------------------------------------
        | Update signed segment URL
        |--------------------------------------------------------------------------
        */

        const updateSignedSegmentUrl = (originalUrl) => {
            const latestUrl = signedUrlRef.current;

            if (!latestUrl) return originalUrl;

            try {
                const latest = new URL(latestUrl);
                const original = new URL(originalUrl);

                const latestPath = latest.pathname;

                const tokenMatch = latestPath.match(
                    /bcdn_token=([^&]+)/
                );

                const expiresMatch = latestPath.match(
                    /expires=([^&]+)/
                );

                if (!tokenMatch || !expiresMatch) {
                    console.warn("Could not extract Bunny token.");
                    return originalUrl;
                }

                const newToken = tokenMatch[1];
                const newExpires = expiresMatch[1];

                const tokenPathIndex =
                    original.pathname.indexOf("token_path=");

                if (tokenPathIndex === -1) {
                    return originalUrl;
                }

                const tokenPath =
                    original.pathname.substring(tokenPathIndex);

                const newPath =
                    `/bcdn_token=${newToken}&expires=${newExpires}&${tokenPath}`;

                return `${original.origin}${newPath}`;

            } catch (error) {
                console.error("Failed to update signed segment URL:", error);
                return originalUrl;
            }
        };

        /*
        |--------------------------------------------------------------------------
        | Schedule token refresh
        |--------------------------------------------------------------------------
        */

        const scheduleRefresh = (expiresIn, refreshFunction) => {
            clearRefreshTimer();

            const refreshAfter = Math.max(
                30,
                (expiresIn - 60) * 1000
            );

            console.log(
                `HLS token refresh scheduled in ${refreshAfter / 1000}s`
            );

            refreshTimerRef.current = setTimeout(
                refreshFunction,
                refreshAfter
            );
        };

        /*
        |--------------------------------------------------------------------------
        | Refresh Bunny token
        |--------------------------------------------------------------------------
        */

        const refreshHls = async () => {
            try {
                console.log("Refreshing HLS token...");

                const response = await getUrl();

                if (cancelled) return;

                const { url, expires_in } = response;

                if (!url) {
                    throw new Error("New Bunny URL was not returned.");
                }

                signedUrlRef.current = url;

                console.log("New HLS token received.");

                scheduleRefresh(expires_in, refreshHls);

            } catch (error) {
                console.error("HLS token refresh failed:", error);

                if (!cancelled) {
                    refreshTimerRef.current = setTimeout(
                        refreshHls,
                        30000
                    );
                }
            }
        };

        /*
        |--------------------------------------------------------------------------
        | Start player
        |--------------------------------------------------------------------------
        */

        const startPlayer = async () => {
            try {
                setLoadingVideo(true);
                setVideoError("");

                console.log("Getting initial HLS URL...");

                const response = await getUrl();

                if (cancelled) return;

                if (!response?.url) {
                    throw new Error("The video URL could not be retrieved.");
                }

                const { url, expires_in } = response;

                console.log("Initial Bunny URL received.");

                signedUrlRef.current = url;

                const video = videoRef.current;

                if (!video) return;

                /*
                | Safari native HLS
                */

                if (
                    video.canPlayType(
                        "application/vnd.apple.mpegurl"
                    )
                ) {
                    video.src = url;

                    video.addEventListener(
                        "loadedmetadata",
                        () => {
                            if (cancelled) return;

                            clearTimeout(startupTimer);
                            setLoadingVideo(false);
                        },
                        { once: true }
                    );
                }

                /*
                | Chrome / Firefox / Edge
                */

                else if (Hls.isSupported()) {

                    class SignedFragmentLoader
                        extends Hls.DefaultConfig.loader {

                        load(context, config, callbacks) {

                            context.url = updateSignedSegmentUrl(
                                context.url
                            );

                            console.log(
                                "Loading segment:",
                                context.url
                            );

                            super.load(context, config, callbacks);
                        }
                    }

                    const hls = new Hls({
                        fLoader: SignedFragmentLoader,
                    });

                    hlsRef.current = hls;

                    hls.loadSource(url);
                    hls.attachMedia(video);

                    hls.on(
                        Hls.Events.MANIFEST_PARSED,
                        () => {
                            if (cancelled) return;

                            clearTimeout(startupTimer);
                            setLoadingVideo(false);
                            setVideoError("");
                        }
                    );

                    hls.on(
                        Hls.Events.ERROR,
                        (event, data) => {
                            console.error("HLS ERROR:", {
                                type: data.type,
                                details: data.details,
                                fatal: data.fatal,
                                url: data.frag?.url,
                                response: data.response,
                                networkDetails: data.networkDetails,
                            });

                            if (data.fatal) {
                                failVideo(
                                    "Unable to play this video. The video server may be unavailable. Please try again later."
                                );

                                hls.destroy();
                                hlsRef.current = null;
                            }
                        }
                    );

                } else {
                    failVideo("HLS playback is not supported by this browser.");
                    return;
                }

                scheduleRefresh(expires_in, refreshHls);

            } catch (error) {
                console.error("HLS start error:", error);

                failVideo(
                    error.message || "Unable to load the video. Please try again."
                );
            }
        };

        startPlayer();

        /*
        |--------------------------------------------------------------------------
        | Cleanup
        |--------------------------------------------------------------------------
        */

        return () => {
            cancelled = true;

            clearTimeout(startupTimer);
            clearRefreshTimer();

            if (hlsRef.current) {
                hlsRef.current.destroy();
                hlsRef.current = null;
            }

            if (videoRef.current) {
                videoRef.current.removeAttribute("src");
                videoRef.current.load();
            }

            signedUrlRef.current = null;
        };

    }, [getUrl, retryCount]);

    return (
        <div
            className="position-relative w-100 h-100 rounded"
            style={{
                background: videoError ? "#f8f9fa" : "#000",
            }}
        >
            {loadingVideo && !videoError && (
                <div className="position-absolute top-50 start-50 translate-middle text-center">
                    <div
                        className="spinner-border text-primary"
                        style={{ width: "3rem", height: "3rem" }}
                    />
                    <p className="mt-3 mb-0">Loading video...</p>
                </div>
            )}

            {videoError && (
                <div className="position-absolute top-50 start-50 translate-middle text-center w-75">
                    <p className="fw-semibold mb-2">
                        Unable to play video
                    </p>

                    <p className="text-muted small">
                        {videoError}
                    </p>

                    <button
                        type="button"
                        className="btn blue-btn"
                        onClick={handleRetry}
                    >
                        Try Again
                    </button>
                </div>
            )}

            {!videoError && (
                <video
                    ref={videoRef}
                    controls
                    playsInline
                    className="w-100 h-100 rounded"
                    onLoadedMetadata={() => {
                        setLoadingVideo(false);
                        setVideoError("");
                    }}
                    onError={() => {
                        setLoadingVideo(false);
                        setVideoError(
                            "The video could not be played. Please try again."
                        );
                    }}
                />
            )}
        </div>
    );
};

export default HLSVideoPlayer;