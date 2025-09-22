document.addEventListener("DOMContentLoaded", () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        const tabId = tab.id;
        const url = tab.url;

        // Check if URL is accessible for content scripts
        if (
            url.startsWith("chrome://") ||
            url.startsWith("chrome-extension://") ||
            url.startsWith("moz-extension://")
        ) {
            document.getElementById("output").innerText =
                "Cannot access this page type (chrome:// URLs are restricted)";
            return;
        }

        // Listen first
        chrome.runtime.onMessage.addListener(function listener(
            message,
            sender,
            sendResponse
        ) {
            if (message.type === "pageText") {
                document.getElementById("output").innerText = message.data;
                chrome.runtime.onMessage.removeListener(listener);
            }
        });

        // Execute content script after listener is ready
        chrome.scripting
            .executeScript({
                target: { tabId },
                files: ["content.js"],
            })
            .catch((error) => {
                console.error("Script injection failed:", error);
                document.getElementById(
                    "output"
                ).innerText = `Cannot extract text: ${error.message}`;
            });
    });
});
