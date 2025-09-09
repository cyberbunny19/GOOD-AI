(() => {
    const allText = document.body.innerText.split('\n');
    const minWords = 5;
    const seen = new Set();

    const filtered = allText
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .map(line => {
            const sentences = line.split(/(?<=[.!?])\s+/);
            return sentences.length > 6 ? sentences.slice(0, 6).join(" ") : line;
        })
        .filter(line => line.split(/\s+/).length >= minWords)
        .filter(line => {
            if (seen.has(line)) return false;
            seen.add(line);
            return true;
        });

    const finalText = filtered.join('\n');

    // Send message to extension
    chrome.runtime.sendMessage({ type: "pageText", data: finalText });
})();
