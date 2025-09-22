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

    // Send message to extension popup
    chrome.runtime.sendMessage({ type: "pageText", data: finalText });
})();
/*
// Function to send text to AI for evaluation
async function evaluateContentWithAI(text) {
    try {
        // Using Hugging Face Inference API (free tier available)
        const response = await fetch('https://api-inference.huggingface.co/models/microsoft/DialoGPT-medium', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer hf_your_token_here' // You'll need to replace this with actual token
            },
            body: JSON.stringify({
                inputs: `Analyze this text and determine if it contains meaningful, educational, or useful content. Respond with only "MEANINGFUL" or "MEANINGLESS": ${text.substring(0, 500)}` // Limit text for API
            })
        });

        if (!response.ok) {
            throw new Error('AI API request failed');
        }

        const result = await response.json();
        const aiResponse = result[0]?.generated_text || '';
        
        // Check if AI response indicates meaningless content
        const isMeaningless = aiResponse.toLowerCase().includes('meaningless');
        
        if (isMeaningless) {
            // Trigger blocker
            chrome.runtime.sendMessage({ action: 'triggerBlocker', reason: 'AI determined content is meaningless' });
        }
        
    } catch (error) {
        console.error('Error communicating with AI service:', error);
        // Fallback: use simple heuristic if AI fails
        const simpleHeuristic = text.length < 100 || text.split(' ').length < 20;
        if (simpleHeuristic) {
            chrome.runtime.sendMessage({ action: 'triggerBlocker', reason: 'Fallback heuristic: content too short' });
        }
    }
}
*/