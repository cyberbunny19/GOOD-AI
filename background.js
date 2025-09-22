// background.js - Enhanced blocking system service worker

// Configuration and state management
const CONFIG = {
    CACHE_DURATION: 5 * 60 * 1000, // 5 minutes
    RATE_LIMIT_WINDOW: 60 * 1000, // 1 minute
    RATE_LIMIT_MAX: 10, // Max requests per minute per tab
    MAX_TEXT_LENGTH: 4000, // Max characters to send to AI
    DEFAULT_MODEL: "gemini-1.5-flash-latest",
};

// Global state
let API_KEY = "";
let EXTENSION_ENABLED = true;
const cache = new Map();
const rateLimits = new Map();

// Initialize extension settings on install AND startup
async function initializeExtension() {
    try {
        const result = await chrome.storage.sync.get(["apiKey", "enabled"]);
        API_KEY = result.apiKey || null;
        EXTENSION_ENABLED = result.enabled !== false;

        console.log("Extension initialized:", {
            enabled: EXTENSION_ENABLED,
            hasApiKey: !!API_KEY,
        });
    } catch (error) {
        console.error("Failed to initialize extension:", error);
    }
}

// Initialize on install
chrome.runtime.onInstalled.addListener(initializeExtension);

// Initialize on startup (when service worker starts)
chrome.runtime.onStartup.addListener(initializeExtension);

// Initialize immediately when script loads
initializeExtension();

// Handle extension icon click - open options page
chrome.action.onClicked.addListener(() => {
    chrome.runtime.openOptionsPage();
});

// Utility functions
function checkRateLimit(tabId) {
    const now = Date.now();
    const key = `tab_${tabId}`;

    if (!rateLimits.has(key)) {
        rateLimits.set(key, []);
    }

    const requests = rateLimits.get(key);
    // Remove old requests outside the window
    const validRequests = requests.filter(
        (time) => now - time < CONFIG.RATE_LIMIT_WINDOW
    );

    if (validRequests.length >= CONFIG.RATE_LIMIT_MAX) {
        return false;
    }

    validRequests.push(now);
    rateLimits.set(key, validRequests);
    return true;
}

function getCacheKey(text) {
    // Simple hash function for caching
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        const char = text.charCodeAt(i);
        hash = (hash << 5) - hash + char;
        hash = hash & hash; // Convert to 32-bit integer
    }
    return hash.toString();
}

function getFromCache(key) {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.timestamp < CONFIG.CACHE_DURATION) {
        return cached.result;
    }
    cache.delete(key);
    return null;
}

function setCache(key, result) {
    cache.set(key, { result, timestamp: Date.now() });
    // Clean old cache entries
    if (cache.size > 100) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
    }
}

function smartTruncate(text, maxLength) {
    if (text.length <= maxLength) return text;

    // Try to truncate at sentence boundaries
    const truncated = text.substring(0, maxLength);
    const lastSentence = truncated.lastIndexOf(". ");
    const lastQuestion = truncated.lastIndexOf("? ");
    const lastExclamation = truncated.lastIndexOf("! ");

    const lastPunctuation = Math.max(
        lastSentence,
        lastQuestion,
        lastExclamation
    );

    if (lastPunctuation > maxLength * 0.7) {
        return truncated.substring(0, lastPunctuation + 1);
    }

    // Fallback: truncate at word boundary
    const lastSpace = truncated.lastIndexOf(" ");
    return lastSpace > maxLength * 0.8
        ? truncated.substring(0, lastSpace) + "..."
        : truncated + "...";
}

// Essential domains that should never be blocked
const ESSENTIAL_DOMAINS = [
    "console.cloud.google.com",
    "cloud.google.com",
    "developers.google.com",
    "github.com",
    "stackoverflow.com",
    "developer.mozilla.org",
    "docs.microsoft.com",
    "aws.amazon.com",
    "azure.microsoft.com",
    "npmjs.com",
    "pypi.org",
    "wikipedia.org",
    "reddit.com",
];

// Smart blocking domains - only block after user interaction
const SMART_BLOCK_DOMAINS = ["youtube.com", "youtu.be"];

// Track user interactions per tab
const tabInteractions = new Map();

function isEssentialDomain(url) {
    try {
        const hostname = new URL(url).hostname.toLowerCase();
        return ESSENTIAL_DOMAINS.some(
            (domain) => hostname === domain || hostname.endsWith("." + domain)
        );
    } catch {
        return false;
    }
}

function isSmartBlockDomain(url) {
    try {
        const hostname = new URL(url).hostname.toLowerCase();
        return SMART_BLOCK_DOMAINS.some(
            (domain) => hostname === domain || hostname.endsWith("." + domain)
        );
    } catch {
        return false;
    }
}

function shouldBlockAfterInteraction(url, tabId) {
    if (!isSmartBlockDomain(url)) return false;

    const interactions = tabInteractions.get(tabId) || {
        clicks: 0,
        timeSpent: 0,
        startTime: Date.now(),
    };
    const timeOnSite = Date.now() - interactions.startTime;

    // Block if user has been on YouTube for more than 2 minutes OR clicked 3+ times
    return timeOnSite > 120000 || interactions.clicks >= 3;
}

async function evaluateContent(pageText, tabId, url) {
    // Check if extension is enabled
    if (!EXTENSION_ENABLED) {
        return { ok: true, result: "useful", reason: "Extension disabled" };
    }

    // Never block essential domains
    if (isEssentialDomain(url)) {
        return {
            ok: true,
            result: {
                classification: "useful",
                reason: "Essential domain",
                isUseless: false,
            },
        };
    }

    // Smart blocking for YouTube - only block after user interaction
    if (isSmartBlockDomain(url)) {
        if (!shouldBlockAfterInteraction(url, tabId)) {
            // Initialize tracking for this tab if not exists
            if (!tabInteractions.has(tabId)) {
                tabInteractions.set(tabId, {
                    clicks: 0,
                    timeSpent: 0,
                    startTime: Date.now(),
                });
            }
            return {
                ok: true,
                result: {
                    classification: "useful",
                    reason: "Initial visit allowed",
                    isUseless: false,
                },
            };
        }
        // If should block after interaction, continue with AI evaluation
    }

    // Check rate limiting
    if (!checkRateLimit(tabId)) {
        return {
            ok: false,
            error: "Rate limit exceeded",
            reason: "Too many requests",
        };
    }

    // Check API key
    if (!API_KEY) {
        return {
            ok: false,
            error: "API key not configured",
            reason: "Missing API key",
        };
    }

    // Smart text preprocessing for better AI performance
    let processedText = pageText
        // Remove excessive whitespace and normalize
        .replace(/\s+/g, " ")
        .trim()
        // Remove common noise patterns
        .replace(
            /\b(cookie|privacy policy|terms of service|subscribe|newsletter)\b/gi,
            ""
        )
        // Remove URLs and email addresses
        .replace(/https?:\/\/[^\s]+/g, "[URL]")
        .replace(
            /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
            "[EMAIL]"
        )
        // Remove excessive punctuation
        .replace(/[.]{3,}/g, "...")
        .replace(/[!]{2,}/g, "!")
        .replace(/[?]{2,}/g, "?");

    // Intelligent truncation - prefer complete sentences
    const truncatedText =
        processedText.length > CONFIG.MAX_TEXT_LENGTH
            ? smartTruncate(processedText, CONFIG.MAX_TEXT_LENGTH)
            : processedText;

    // Check cache
    const cacheKey = getCacheKey(truncatedText);
    const cached = getFromCache(cacheKey);
    if (cached) {
        console.log("Cache hit for content evaluation");
        return { ok: true, result: cached, reason: "Cached result" };
    }

    const systemPrompt = `TASK: Binary classification of web content quality with reasoning.

OUTPUT FORMAT:
Line 1: "useful" or "useless"
Line 2: Brief reason (max 10 words)

CRITERIA:
USEFUL = Educational, factual, informative, problem-solving content
USELESS = Spam, clickbait, ads, filler, low-effort content

EXAMPLES:
- Wikipedia articles, tutorials, documentation → useful
- "Click here for amazing deals!", Lorem ipsum → useless

RULE: If mixed content, judge by majority value.

## ANALYZE THIS CONTENT:
${truncatedText}

CLASSIFICATION:`;

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.DEFAULT_MODEL}:generateContent?key=${API_KEY}`;

    try {
        const response = await fetch(apiUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [{ text: systemPrompt }],
                    },
                ],
                generationConfig: {
                    maxOutputTokens: 20, // Allow for classification + reason
                    temperature: 0.0, // Maximum consistency
                    topP: 0.1, // Focus on most likely tokens
                    topK: 10, // Allow more vocabulary for reasons
                    stopSequences: ["\n\n"], // Stop after two lines
                },
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            console.error("API error:", response.status, data);
            return {
                ok: false,
                error: data?.error?.message || "API request failed",
                raw: data,
            };
        }

        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (text) {
            const lines = text.trim().split("\n");
            const classification = lines[0]?.toLowerCase() || "";
            const reason = lines[1]?.trim() || "No reason provided";

            const result = {
                classification: classification,
                reason: reason,
                isUseless: classification === "useless",
            };

            setCache(cacheKey, result);
            return { ok: true, result, raw: data };
        } else {
            return { ok: false, error: "No candidate text", raw: data };
        }
    } catch (err) {
        console.error("Fetch error:", err);
        return { ok: false, error: err.message };
    }
}

// Enhanced message listener with better error handling
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "aiRequest") {
        const pageText = message.text || "";
        const tabId = sender.tab?.id;
        const url = sender.tab?.url;

        console.log("AI request received:", {
            textLength: pageText.length,
            tabId,
            url: url?.substring(0, 50) + "...",
        });

        evaluateContent(pageText, tabId, url)
            .then((result) => {
                console.log("AI evaluation result:", result);
                sendResponse(result);
            })
            .catch((err) => {
                console.error("Evaluation error:", err);
                sendResponse({ ok: false, error: err.message });
            });

        return true; // Async response
    }

    // Handle configuration updates
    if (message?.type === "updateConfig") {
        const { apiKey, enabled } = message;

        if (apiKey !== undefined) {
            API_KEY = apiKey;
            console.log("API key updated:", !!API_KEY);
        }
        if (enabled !== undefined) {
            EXTENSION_ENABLED = enabled;
            console.log("Extension enabled:", EXTENSION_ENABLED);
        }

        // Save to storage
        chrome.storage.sync
            .set({
                apiKey: API_KEY,
                enabled: EXTENSION_ENABLED,
            })
            .then(() => {
                console.log("Settings saved to storage successfully");
                sendResponse({ ok: true });
            })
            .catch((error) => {
                console.error("Failed to save settings:", error);
                sendResponse({ ok: false, error: error.message });
            });

        return true;
    }

    // Handle status requests
    if (message?.type === "getStatus") {
        sendResponse({
            enabled: EXTENSION_ENABLED,
            hasApiKey: !!API_KEY,
            cacheSize: cache.size,
        });
        return true;
    }

    // Handle user interaction tracking for smart blocking
    if (message?.type === "trackInteraction") {
        const tabId = sender.tab?.id;
        if (tabId) {
            const interactions = tabInteractions.get(tabId) || {
                clicks: 0,
                timeSpent: 0,
                startTime: Date.now(),
            };
            interactions.clicks += 1;
            tabInteractions.set(tabId, interactions);
            console.log(`Interaction tracked for tab ${tabId}:`, interactions);
        }
        return true;
    }
});
