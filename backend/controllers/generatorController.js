const pool = require('../config/db');

exports.generatePlan = async (req, res) => {
    try {
        const userId = req.user.id;
        const { goal, days = 3, level = 'intermediate' } = req.body; // 'hypertrophy', 'strength', 'endurance', 'weight_loss'

        // Deactivate old plans
        await pool.query(`UPDATE WorkoutPlans SET is_active = FALSE WHERE user_id = ?`, [userId]);

        // Create new plan
        const goalStr = goal.charAt(0).toUpperCase() + goal.slice(1);
        const levelStr = level.charAt(0).toUpperCase() + level.slice(1);
        const planName = `AI ${levelStr} ${goalStr} Program (${days} Days)`;
        const [planResult] = await pool.query(`
            INSERT INTO WorkoutPlans (user_id, plan_name, goal)
            VALUES (?, ?, ?)
        `, [userId, planName, goal]);
        const planId = planResult.insertId;

        // Fetch exercises from database
        const [exercises] = await pool.query(`SELECT id, muscle_group, name FROM Exercises`);

        const apiKey = process.env.GEMINI_API_KEY;
        let planExercises = [];
        let useFallback = true;
        
        if (apiKey && apiKey !== 'your_gemini_api_key_here') {
            try {
                const prompt = `You are an expert AI personal trainer. Given a user's fitness goal "${goal}" (experience level: "${level}") and this list of available exercises:
${JSON.stringify(exercises.map(e => ({ id: e.id, name: e.name, muscle_group: e.muscle_group })))}

Please generate a customized ${days}-day workout plan using ONLY exercises from the provided list.
Output the plan in exact JSON format matching this schema:
{
  "exercises": [
    { "exercise_id": <id>, "day_number": <integer from 1 to ${days}>, "target_sets": <number>, "target_reps": <number>, "order_in_workout": <number> }
  ]
}
Return only the raw JSON. Do not include markdown code block formatting (like \`\`\`json). Ensure target_sets is between 2 and 5 and target_reps is between 5 and 20. Make sure to choose around 3 to 4 exercises per day.`;

                const geminiRes = await fetch(
                    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts: [{ text: prompt }] }]
                        })
                    }
                );

                if (geminiRes.ok) {
                    const data = await geminiRes.json();
                    let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
                    const parsed = JSON.parse(rawText);
                    if (parsed && Array.isArray(parsed.exercises)) {
                        planExercises = parsed.exercises;
                        useFallback = false;
                        console.log('[AI Plan Generator] Successfully generated plan using Gemini API');
                    }
                }
            } catch (err) {
                console.warn('[AI Plan Generator] Gemini API plan generation failed, falling back:', err.message);
            }
        }

        if (useFallback) {
            console.log('[AI Plan Generator] Using programmatically structured fallback planner');
            let targetSets = 3;
            let targetReps = 10;
            if (goal === 'strength') { targetSets = 5; targetReps = 5; }
            if (goal === 'endurance' || goal === 'weight_loss') { targetSets = 3; targetReps = 15; }

            const getEx = (muscle) => {
                const list = exercises.filter(e => e.muscle_group === muscle);
                return list.length > 0 ? list[Math.floor(Math.random() * list.length)] : exercises[0];
            };

            planExercises = [];
            for (let day = 1; day <= days; day++) {
                let muscles = ['Chest', 'Shoulders', 'Triceps'];
                if (day % 3 === 2) muscles = ['Back', 'Biceps', 'Core'];
                else if (day % 3 === 0) muscles = ['Legs', 'Core', 'Glutes'];
                
                muscles.forEach((m, idx) => {
                    planExercises.push({
                        day_number: day,
                        exercise_id: getEx(m).id,
                        target_sets: targetSets,
                        target_reps: targetReps,
                        order_in_workout: idx + 1
                    });
                });
            }
        }

        for (const pe of planExercises) {
            await pool.query(`
                INSERT INTO PlanExercises (plan_id, exercise_id, day_number, target_sets, target_reps, order_in_workout)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [planId, pe.exercise_id, pe.day_number, pe.target_sets, pe.target_reps, pe.order_in_workout]);
        }

        res.json({ message: 'Plan generated successfully', planId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error generating plan', details: err.message });
    }
};

exports.getActivePlan = async (req, res) => {
    try {
        const userId = req.user.id;
        const [plans] = await pool.query(`SELECT * FROM WorkoutPlans WHERE user_id = ? AND is_active = TRUE LIMIT 1`, [userId]);
        
        if (plans.length === 0) {
            return res.json({ plan: null });
        }

        const plan = plans[0];
        const [exercises] = await pool.query(`
            SELECT pe.*, e.name, e.muscle_group 
            FROM PlanExercises pe
            JOIN Exercises e ON pe.exercise_id = e.id
            WHERE pe.plan_id = ?
            ORDER BY pe.day_number, pe.order_in_workout
        `, [plan.id]);

        plan.exercises = exercises;
        res.json({ plan });
    } catch (err) {
        res.status(500).json({ error: 'Server error fetching plan', details: err.message });
    }
};
