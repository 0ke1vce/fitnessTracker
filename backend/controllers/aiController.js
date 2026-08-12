const pool = require('../config/db');

exports.chatWithAI = async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) {
            return res.status(400).json({ error: 'Message is required' });
        }

        const apiKey = process.env.GEMINI_API_KEY;
        
        // If GEMINI_API_KEY is not defined, use a fallback mock logic
        if (!apiKey || apiKey === 'your_gemini_api_key_here') {
            console.log('[AI] GEMINI_API_KEY is not set. Falling back to mock responses.');
            let reply = "I'm your FitBot AI assistant! Keep pushing hard! Let me know if you need a new routine. (Note: Set GEMINI_API_KEY in backend/.env to unlock real AI answers!)";
            
            const lowerMsg = message.toLowerCase();
            if (lowerMsg.includes('workout') || lowerMsg.includes('routine')) {
                reply = "I can generate a customized routine for you! Go to the Workouts tab and click 'AI Generate Plan'.";
            } else if (lowerMsg.includes('tired') || lowerMsg.includes('sore') || lowerMsg.includes('rest')) {
                reply = "Listen to your body! Consider an active recovery day. Your muscles grow while you rest!";
            } else if (lowerMsg.includes('eat') || lowerMsg.includes('food') || lowerMsg.includes('diet') || lowerMsg.includes('nutrition')) {
                reply = "Nutrition is key! Aim for 1.6 to 2.2 grams of protein per kg of bodyweight to maximize muscle growth and recovery.";
            }
            
            return res.json({ reply });
        }

        const prompt = `You are a friendly, motivating virtual fitness coach named FitBot AI. 
Keep your answers concise, practical, and highly focused on exercise, recovery, nutrition, and workout science. 
Keep the response to 1-2 short paragraphs maximum so it fits nicely in the user's chat widget.

User says: "${message}"`;

        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }]
                })
            }
        );

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Gemini API error status ${response.status}: ${errText}`);
        }

        const data = await response.json();
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Sorry, I couldn't process that response.";
        res.json({ reply });

    } catch (err) {
        console.error('[AI Chat Error]', err.message);
        res.status(500).json({ error: 'Server error interacting with AI', details: err.message });
    }
};
