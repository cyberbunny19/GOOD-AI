document.addEventListener("DOMContentLoaded", () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tabId = tabs[0].id;

        // Listen first
        chrome.runtime.onMessage.addListener(function listener(message, sender, sendResponse) {
            if (message.type === "pageText") {
                document.getElementById("output").innerText = message.data;
                chrome.runtime.onMessage.removeListener(listener); // remove listener after receiving
            }
        });

        // Execute content script after listener is ready
        chrome.scripting.executeScript({
            target: { tabId },
            files: ["content.js"]
        });
    });
});
