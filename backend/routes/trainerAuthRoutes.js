const express = require('express');
const router = express.Router();
const { trainerRegister, trainerLogin, getMyClients, getTrainerProfile } = require('../controllers/trainerAuthController');
const { protect, requireRole } = require('../middleware/authMiddleware');

router.post('/register', trainerRegister);
router.post('/login', trainerLogin);
router.get('/clients', protect, requireRole('trainer'), getMyClients);
router.get('/me', protect, requireRole('trainer'), getTrainerProfile);

module.exports = router;
