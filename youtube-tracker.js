// youtube-tracker.js - Track user interactions on YouTube for smart blocking

// Only run on YouTube domains
if (
    window.location.hostname.includes("youtube.com") ||
    window.location.hostname.includes("youtu.be")
) {
    let interactionCount = 0;
    let trackingActive = true;

    // Track clicks on video elements, thumbnails, and navigation
    function trackInteraction(event) {
        if (!trackingActive) return;

        const target = event.target;
        const isVideoInteraction =
            target.closest("video") || // Video player
            target.closest('[id*="thumbnail"]') || // Video thumbnails
            target.closest("ytd-video-renderer") || // Video items
            target.closest("ytd-compact-video-renderer") || // Sidebar videos
            target.closest(".ytp-play-button") || // Play button
            target.closest("#movie_player") || // Video player area
            target.closest('a[href*="/watch"]'); // Watch links

        if (isVideoInteraction) {
            interactionCount++;
            console.log(`YouTube interaction ${interactionCount} detected`);

            // Send interaction to background script
            try {
                chrome.runtime.sendMessage({
                    type: "trackInteraction",
                    count: interactionCount,
                    url: window.location.href,
                });
            } catch (error) {
                console.log(
                    "Could not send interaction tracking:",
                    error.message
                );
                trackingActive = false;
            }
        }
    }

    // Add click listener
    document.addEventListener("click", trackInteraction, true);

    // Also track when videos start playing
    document.addEventListener(
        "play",
        (event) => {
            if (event.target.tagName === "VIDEO") {
                trackInteraction({ target: event.target });
            }
        },
        true
    );

    // Clean up on page unload
    window.addEventListener("beforeunload", () => {
        document.removeEventListener("click", trackInteraction, true);
        trackingActive = false;
    });

    console.log("YouTube interaction tracking initialized");
}
