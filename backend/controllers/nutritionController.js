const pool = require('../config/db');

// Get all meals for a specific date
exports.getMeals = async (req, res) => {
    try {
        const userId = req.user.id;
        const date = req.query.date || new Date().toISOString().split('T')[0]; // YYYY-MM-DD

        const [meals] = await pool.query(
            'SELECT * FROM Meals WHERE user_id = ? AND date = ? ORDER BY created_at ASC',
            [userId, date]
        );

        res.json({ meals });
    } catch (err) {
        console.error('[Nutrition getMeals error]', err.message);
        res.status(500).json({ error: 'Server error fetching meals', details: err.message });
    }
};

// Add a meal
exports.addMeal = async (req, res) => {
    try {
        const userId = req.user.id;
        const { date, name, calories, protein, carbs, fats } = req.body;

        if (!name || !date) {
            return res.status(400).json({ error: 'Meal name and date are required' });
        }

        const [result] = await pool.query(
            'INSERT INTO Meals (user_id, date, name, calories, protein, carbs, fats) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [userId, date, name, calories || 0, protein || 0.0, carbs || 0.0, fats || 0.0]
        );

        res.status(201).json({
            message: 'Meal logged successfully',
            meal: {
                id: result.insertId,
                user_id: userId,
                date,
                name,
                calories: calories || 0,
                protein: protein || 0.0,
                carbs: carbs || 0.0,
                fats: fats || 0.0
            }
        });
    } catch (err) {
        console.error('[Nutrition addMeal error]', err.message);
        res.status(500).json({ error: 'Server error logging meal', details: err.message });
    }
};

// Delete a meal
exports.deleteMeal = async (req, res) => {
    try {
        const userId = req.user.id;
        const mealId = req.params.id;

        const [result] = await pool.query(
            'DELETE FROM Meals WHERE id = ? AND user_id = ?',
            [mealId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Meal not found or unauthorized' });
        }

        res.json({ message: 'Meal entry removed', id: mealId });
    } catch (err) {
        console.error('[Nutrition deleteMeal error]', err.message);
        res.status(500).json({ error: 'Server error deleting meal', details: err.message });
    }
};

// AI Macro Estimator (Using Gemini)
exports.estimateMealMacros = async (req, res) => {
    try {
        const { description } = req.body;
        if (!description) {
            return res.status(400).json({ error: 'Meal description is required for estimation' });
        }

        const apiKey = process.env.GEMINI_API_KEY;

        // Fallback mock logic if key is missing
        if (!apiKey || apiKey === 'your_gemini_api_key_here') {
            console.log('[AI Macros] GEMINI_API_KEY is not set. Using fallback mock estimator.');
            let mealDetails = {
                name: description,
                calories: 350,
                protein: 20,
                carbs: 40,
                fats: 10
            };

            const lower = description.toLowerCase();
            if (lower.includes('egg')) {
                mealDetails = { name: 'Boiled/Fried Eggs', calories: 210, protein: 18, carbs: 2, fats: 15 };
            } else if (lower.includes('shake') || lower.includes('protein')) {
                mealDetails = { name: 'Whey Protein Shake', calories: 140, protein: 25, carbs: 3, fats: 2 };
            } else if (lower.includes('chicken')) {
                mealDetails = { name: 'Grilled Chicken Breast', calories: 280, protein: 45, carbs: 0, fats: 6 };
            } else if (lower.includes('banana')) {
                mealDetails = { name: 'Fresh Banana', calories: 105, protein: 1, carbs: 27, fats: 0 };
            } else if (lower.includes('rice')) {
                mealDetails = { name: 'Cooked White Rice', calories: 200, protein: 4, carbs: 44, fats: 0 };
            }

            return res.json(mealDetails);
        }

        const prompt = `You are an expert nutritionist, diet coach, and meal analyzer. Please analyze the following meal description and estimate its calories and macronutrients: "${description}".

Format your output in exact JSON format:
{
  "name": "<standardized name of meal>",
  "calories": <number>,
  "protein": <number>,
  "carbs": <number>,
  "fats": <number>
}

Return ONLY the raw JSON. Do not include markdown code block syntax (like \`\`\`json). Provide your best professional estimate based on nutritional data databases.`;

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
            throw new Error(`Gemini API returned status ${response.status}: ${errText}`);
        }

        const data = await response.json();
        let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        // Clean up markdown block if Gemini included it
        rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();

        try {
            const parsed = JSON.parse(rawText);
            res.json({
                name: parsed.name || description,
                calories: Number(parsed.calories) || 0,
                protein: Number(parsed.protein) || 0,
                carbs: Number(parsed.carbs) || 0,
                fats: Number(parsed.fats) || 0
            });
        } catch (parseError) {
            console.warn('[AI Macros] Failed parsing Gemini output as JSON, falling back:', rawText);
            // Fallback response inside error handler
            res.json({
                name: description,
                calories: 250,
                protein: 10,
                carbs: 30,
                fats: 8
            });
        }

    } catch (err) {
        console.error('[AI Macros error]', err.message);
        res.status(500).json({ error: 'Server error estimating meal macros', details: err.message });
    }
};
