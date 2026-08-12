const pool = require('../config/db');

// Helper function to calculate macros scientifically using Mifflin-St Jeor
function calculateScientificMacros(weight, height, age, goal = 'hypertrophy') {
    let w = Number(weight) || 75;
    let h = Number(height) || 170;
    let a = Number(age) || 25;
    
    // Clamp to reasonable ranges
    if (w < 30 || w > 300) w = 75;
    if (h < 100 || h > 250) h = 170;
    if (a < 10 || a > 100) a = 25;

    // Mifflin-St Jeor BMR
    const bmr = (10 * w) + (6.25 * h) - (5 * a);
    let tdee = Math.round(bmr * 1.375);
    
    if (goal === 'weight_loss') {
        tdee -= 500;
    } else if (goal === 'hypertrophy' || goal === 'strength') {
        tdee += 300;
    }
    
    tdee = Math.max(tdee, 1200);

    let proteinMult = 2.0;
    if (goal === 'weight_loss') proteinMult = 2.2;
    if (goal === 'endurance') proteinMult = 1.6;
    
    const protein = Math.round(w * proteinMult);
    const fats = Math.round((tdee * 0.25) / 9);
    const proteinCal = protein * 4;
    const fatsCal = fats * 9;
    const carbs = Math.max(Math.round((tdee - proteinCal - fatsCal) / 4), 50);

    return {
        calories: tdee,
        protein,
        carbs,
        fats
    };
}

const getProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const [users] = await pool.query(
            'SELECT id, name, email, age, weight, height, goal_weight, profile_image, target_calories, target_protein, target_carbs, target_fats, primary_goal FROM Users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json(users[0]);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error fetching profile' });
    }
};

const updateProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        const { name, age, weight, height, goal_weight, profile_image, target_calories, target_protein, target_carbs, target_fats, primary_goal } = req.body;

        if (!name) {
            return res.status(400).json({ message: 'Name is required' });
        }

        // Validate height, weight, age
        if (weight !== undefined && weight !== null && weight !== '') {
            const w = Number(weight);
            if (isNaN(w) || w < 10 || w > 500) {
                return res.status(400).json({ message: 'Weight must be between 10 and 500 kg' });
            }
        }
        if (height !== undefined && height !== null && height !== '') {
            const h = Number(height);
            if (isNaN(h) || h < 30 || h > 300) {
                return res.status(400).json({ message: 'Height must be between 30 and 300 cm' });
            }
        }
        if (age !== undefined && age !== null && age !== '') {
            const a = Number(age);
            if (isNaN(a) || a < 1 || a > 120) {
                return res.status(400).json({ message: 'Age must be between 1 and 120' });
            }
        }
        if (goal_weight !== undefined && goal_weight !== null && goal_weight !== '') {
            const gw = Number(goal_weight);
            if (isNaN(gw) || gw < 10 || gw > 500) {
                return res.status(400).json({ message: 'Goal weight must be between 10 and 500 kg' });
            }
        }

        // Fetch existing to merge and check for changes
        const [existing] = await pool.query(
            'SELECT age, weight, height, primary_goal, target_calories, target_protein, target_carbs, target_fats FROM Users WHERE id = ?',
            [userId]
        );

        if (existing.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        const user = existing[0];
        const newAge = (age !== undefined && age !== null && age !== '') ? Number(age) : user.age;
        const newWeight = (weight !== undefined && weight !== null && weight !== '') ? Number(weight) : user.weight;
        const newHeight = (height !== undefined && height !== null && height !== '') ? Number(height) : user.height;
        const newGoal = primary_goal || user.primary_goal || 'hypertrophy';

        let finalCalories = target_calories !== undefined ? target_calories : user.target_calories;
        let finalProtein = target_protein !== undefined ? target_protein : user.target_protein;
        let finalCarbs = target_carbs !== undefined ? target_carbs : user.target_carbs;
        let finalFats = target_fats !== undefined ? target_fats : user.target_fats;

        // Force recalculate if weight/height/age/goal changed, or if target_calories is default/unset
        const weightChanged = weight !== undefined && Number(weight) !== Number(user.weight);
        const heightChanged = height !== undefined && Number(height) !== Number(user.height);
        const ageChanged = age !== undefined && Number(age) !== Number(user.age);
        const goalChanged = primary_goal !== undefined && primary_goal !== user.primary_goal;

        if (weightChanged || heightChanged || ageChanged || goalChanged || !finalCalories || finalCalories === 2000) {
            if (newWeight && newHeight && newAge) {
                const calculated = calculateScientificMacros(newWeight, newHeight, newAge, newGoal);
                finalCalories = calculated.calories;
                finalProtein = calculated.protein;
                finalCarbs = calculated.carbs;
                finalFats = calculated.fats;
            }
        }

        // Fallback defaults
        finalCalories = finalCalories || 2000;
        finalProtein = finalProtein || 150;
        finalCarbs = finalCarbs || 200;
        finalFats = finalFats || 65;

        await pool.query(
            'UPDATE Users SET name = ?, age = ?, weight = ?, height = ?, goal_weight = ?, profile_image = ?, target_calories = ?, target_protein = ?, target_carbs = ?, target_fats = ?, primary_goal = ? WHERE id = ?',
            [
                name, 
                newAge, 
                newWeight, 
                newHeight, 
                goal_weight ? Number(goal_weight) : null, 
                profile_image || null,
                finalCalories,
                finalProtein,
                finalCarbs,
                finalFats,
                newGoal,
                userId
            ]
        );

        res.json({ message: 'Profile updated successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error updating profile' });
    }
};

module.exports = { getProfile, updateProfile };
