// options.js - Settings page functionality

document.addEventListener("DOMContentLoaded", async () => {
    const elements = {
        status: document.getElementById("status"),
        extensionEnabled: document.getElementById("extensionEnabled"),
        apiKey: document.getElementById("apiKey"),
        saveBtn: document.getElementById("saveBtn"),
        testBtn: document.getElementById("testBtn"),
        cacheSize: document.getElementById("cacheSize"),
        apiStatus: document.getElementById("apiStatus"),
    };

    // Load current settings
    await loadSettings();

    // Event listeners
    elements.saveBtn.addEventListener("click", saveSettings);
    elements.testBtn.addEventListener("click", testAPI);

    async function loadSettings() {
        try {
            // Get settings from storage
            const result = await chrome.storage.sync.get(["apiKey", "enabled"]);

            elements.extensionEnabled.checked = result.enabled !== false;
            elements.apiKey.value = result.apiKey || "";

            // Get status from background script
            chrome.runtime.sendMessage({ type: "getStatus" }, (response) => {
                if (response) {
                    updateStats(response);
                }
            });
        } catch (error) {
            showStatus("Error loading settings: " + error.message, "error");
        }
    }

    async function saveSettings() {
        try {
            const apiKey = elements.apiKey.value.trim();
            const enabled = elements.extensionEnabled.checked;

            // Validate API key format
            if (apiKey && !apiKey.startsWith("AIza")) {
                showStatus(
                    'Invalid API key format. Google API keys start with "AIza"',
                    "error"
                );
                return;
            }

            // Save to storage
            await chrome.storage.sync.set({
                apiKey: apiKey,
                enabled: enabled,
            });

            // Update background script
            chrome.runtime.sendMessage(
                {
                    type: "updateConfig",
                    apiKey: apiKey,
                    enabled: enabled,
                },
                (response) => {
                    if (response && response.ok) {
                        showStatus("Settings saved successfully!", "success");
                        updateStats({
                            enabled: enabled,
                            hasApiKey: !!apiKey,
                        });
                    } else {
                        showStatus("Error updating background script", "error");
                    }
                }
            );
        } catch (error) {
            showStatus("Error saving settings: " + error.message, "error");
        }
    }

    async function testAPI() {
        const apiKey = elements.apiKey.value.trim();

        if (!apiKey) {
            showStatus("Please enter an API key first", "error");
            return;
        }

        elements.testBtn.disabled = true;
        elements.testBtn.textContent = "Testing...";
        showStatus("Testing API connection...", "info");

        try {
            const testUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

            const response = await fetch(testUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [
                                {
                                    text: 'Test message. Respond with just "useful".',
                                },
                            ],
                        },
                    ],
                    generationConfig: {
                        maxOutputTokens: 10,
                        temperature: 0.1,
                    },
                }),
            });

            const data = await response.json();

            if (response.ok && data.candidates && data.candidates[0]) {
                showStatus("API test successful! ✅", "success");
                elements.apiStatus.textContent = "✅ Working";
            } else {
                showStatus(
                    `API test failed: ${
                        data.error?.message || "Unknown error"
                    }`,
                    "error"
                );
                elements.apiStatus.textContent = "❌ Failed";
            }
        } catch (error) {
            showStatus(`API test failed: ${error.message}`, "error");
            elements.apiStatus.textContent = "❌ Error";
        } finally {
            elements.testBtn.disabled = false;
            elements.testBtn.textContent = "Test API";
        }
    }

    function showStatus(message, type) {
        elements.status.textContent = message;
        elements.status.className = `status ${type}`;
        elements.status.style.display = "block";

        if (type === "success") {
            setTimeout(() => {
                elements.status.style.display = "none";
            }, 3000);
        }
    }

    function updateStats(status) {
        elements.cacheSize.textContent = status.cacheSize || 0;
        elements.apiStatus.textContent = status.hasApiKey
            ? status.enabled
                ? "✅ Ready"
                : "⏸️ Disabled"
            : "❌ No Key";
    }
});
