const pool = require('../config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_fitness_key_2026_fallback';

const generateToken = (id, role = 'user') => {
    return jwt.sign({ id, role }, JWT_SECRET, { expiresIn: '1d' });
};

const validateEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(email).toLowerCase());
};

const registerUser = async (req, res) => {
    try {
        let { name, email, password, age, weight, height } = req.body;
        
        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Please provide name, email, and password.' });
        }

        email = email.trim().toLowerCase();
        name = name.trim();

        if (!validateEmail(email)) {
            return res.status(400).json({ message: 'Please provide a valid email address.' });
        }

        if (password.length < 6) {
            return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
        }

        // Check if user exists
        const [existingUsers] = await pool.query('SELECT id FROM Users WHERE email = ?', [email]);
        if (existingUsers.length > 0) {
            return res.status(400).json({ message: 'An account with this email already exists.' });
        }

        // Hash password with 12 salt rounds
        const hashedPassword = await bcrypt.hash(password, 12);

        // Create user
        const [result] = await pool.query(
            'INSERT INTO Users (name, email, password, age, weight, height, role) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [name, email, hashedPassword, age || null, weight || null, height || null, 'user']
        );

        if (result.insertId) {
            res.status(201).json({
                id: result.insertId,
                name,
                email,
                role: 'user',
                token: generateToken(result.insertId, 'user')
            });
        } else {
            res.status(400).json({ message: 'Invalid user data provided.' });
        }
    } catch (error) {
        console.error('[AUTH REGISTER ERROR]', error);
        res.status(500).json({ message: 'Server error during registration.' });
    }
};

const loginUser = async (req, res) => {
    try {
        let { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'Please provide email and password.' });
        }

        email = email.trim().toLowerCase();

        const [users] = await pool.query('SELECT * FROM Users WHERE email = ?', [email]);
        const user = users[0];

        if (user && (await bcrypt.compare(password, user.password))) {
            // Check if user has trainer record
            let role = user.role || 'user';
            let trainerId = null;
            if (role === 'trainer') {
                const [tr] = await pool.query('SELECT id FROM Trainers WHERE user_id = ?', [user.id]);
                if (tr.length > 0) trainerId = tr[0].id;
            }

            res.json({
                id: user.id,
                name: user.name,
                email: user.email,
                role: role,
                trainerId: trainerId,
                token: jwt.sign({ id: user.id, role, trainerId }, JWT_SECRET, { expiresIn: '1d' })
            });
        } else {
            res.status(401).json({ message: 'Invalid email or password.' });
        }
    } catch (error) {
        console.error('[AUTH LOGIN ERROR]', error);
        res.status(500).json({ message: 'Server error during login.' });
    }
};

module.exports = { registerUser, loginUser };

