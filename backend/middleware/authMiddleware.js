const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_fitness_key_2026_fallback';

const protect = (req, res, next) => {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer')) {
        console.log('[AUTH] No valid Bearer token found in header');
        return res.status(401).json({ message: 'Not authorized, no token' });
    }

    try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        console.log('[AUTH] Token verification failed:', error.message);
        return res.status(401).json({ message: 'Not authorized, token failed' });
    }
};

const requireRole = (role) => {
    return (req, res, next) => {
        const userRole = req.user && (req.user.role || 'user');
        if (userRole !== role) {
            console.log(`[AUTH] Access forbidden: requires ${role} role (user has: ${userRole})`);
            return res.status(403).json({ message: `Forbidden: requires ${role} role` });
        }
        next();
    };
};

module.exports = { protect, requireRole };
