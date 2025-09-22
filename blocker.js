// blocker.js — use message passing to the background service worker for network calls.
function modelResponse(pageText) {
    return new Promise((resolve, reject) => {
        // Check if extension context is still valid
        if (!chrome.runtime?.id) {
            return reject(new Error("Extension context invalidated"));
        }

        try {
            chrome.runtime.sendMessage(
                { type: "aiRequest", text: pageText },
                (response) => {
                    if (chrome.runtime.lastError) {
                        return reject(
                            new Error(chrome.runtime.lastError.message)
                        );
                    }
                    if (!response)
                        return reject(new Error("No response from background"));
                    if (!response.ok)
                        return reject(
                            new Error(response.error || "AI request failed")
                        );
                    resolve(response.result);
                }
            );
        } catch (error) {
            reject(new Error("Failed to send message: " + error.message));
        }
    });
}

function blockPage(reason = "Content classified as useless") {
    document.documentElement.innerHTML = `
  <head>
    <title>Access Denied</title>
    <style>
      body { 
        background: #1e1e2f;
        color: #f4f4f4; 
        display: flex; 
        align-items: center; 
        justify-content: center; 
        height: 100vh; 
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        margin: 0;
      }
      .blocked-message {
        text-align: center;
        background: #2a2a3d;
        padding: 40px;
        border-radius: 12px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        max-width: 500px;
        width: 90%;
      }
      .blocked-message h1 {
        font-size: 2em;
        margin-bottom: 15px;
        font-weight: 600;
        color: #ff4d4f;
      }
      .blocked-message .icon {
        font-size: 3em;
        margin-bottom: 15px;
        color: #ff4d4f;
      }
      .blocked-message p {
        margin: 0 0 15px;
        font-size: 1rem;
        color: #ddd;
      }
      .blocked-message .reason {
        background: #3a3a4f;
        padding: 12px;
        border-radius: 6px;
        margin: 15px 0;
        font-style: italic;
        color: #f4f4f4;
      }
      .blocked-message .info {
        font-size: 0.85rem;
        color: #aaa;
        margin-top: 20px;
      }
    </style>
  </head>
  <body>
    <div class="blocked-message">
      <div class="icon">🚫</div>
      <h1>Access Denied</h1>
      <p>This page has been blocked by the AI content filter.</p>
      <div class="reason">
        <strong>Reason:</strong> ${reason}
      </div>
      <div class="info">
        To proceed, you may whitelist this domain in the extension settings.
      </div>
    </div>
  </body>
`;
}

// Prevent multiple blocks and scans
let alreadyBlocked = false;
let isScanning = false;
let lastContentHash = null;

// Simple hash function for content comparison
function hashContent(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        const char = text.charCodeAt(i);
        hash = (hash << 5) - hash + char;
        hash = hash & hash; // Convert to 32-bit integer
    }
    return hash;
}

async function scanAndBlock() {
    if (alreadyBlocked || isScanning) return;

    // Check if extension context is still valid
    if (!chrome.runtime?.id) {
        console.warn("Extension context invalidated, stopping scan");
        return;
    }

    const bodyText = document.body ? document.body.innerText : "";
    if (!bodyText.trim()) {
        return;
    }

    // Check if content has changed significantly
    const contentHash = hashContent(bodyText.substring(0, 1000)); // Hash first 1000 chars
    if (lastContentHash === contentHash) {
        return; // Content hasn't changed, skip scan
    }

    isScanning = true;
    lastContentHash = contentHash;

    try {
        const aiResult = await modelResponse(bodyText);
        console.log("AI evaluation result:", aiResult);

        // Handle new response format with classification and reason
        if (aiResult.isUseless || aiResult.classification === "useless") {
            alreadyBlocked = true;
            const reason = aiResult.reason || "Content classified as useless";
            blockPage(reason);
        }
    } catch (err) {
        // Only log non-context errors to avoid spam
        if (!err.message.includes("Extension context invalidated")) {
            console.error("AI model error:", err);
        }
    } finally {
        isScanning = false;
    }
}

// Debounce helper
function debounce(fn, wait = 500) {
    let t;
    return (...args) => {
        clearTimeout(t);
        t = setTimeout(() => fn(...args), wait);
    };
}

// Initial scan
scanAndBlock();

// Watch for dynamic content changes (debounced and throttled)
const debouncedScan = debounce(() => {
    scanAndBlock();
}, 2000); // Increased debounce time to 2 seconds

const observer = new MutationObserver((mutations) => {
    // Only trigger if there are significant changes
    const hasSignificantChanges = mutations.some(
        (mutation) =>
            mutation.type === "childList" &&
            (mutation.addedNodes.length > 0 ||
                mutation.removedNodes.length > 0) &&
            Array.from(mutation.addedNodes).some(
                (node) =>
                    node.nodeType === Node.ELEMENT_NODE &&
                    node.textContent &&
                    node.textContent.trim().length > 50
            )
    );

    if (hasSignificantChanges) {
        debouncedScan();
    }
});

// Safe target (document.body may be null early)
const target = document.body || document.documentElement;
if (target) {
    observer.observe(target, {
        childList: true,
        subtree: true,
        characterData: false, // Don't watch for text changes, only element changes
    });
}

// Cleanup observer when extension context is invalidated
window.addEventListener("beforeunload", () => {
    if (observer) {
        observer.disconnect();
    }
});
