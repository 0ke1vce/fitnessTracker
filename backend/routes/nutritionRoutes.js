const express = require('express');
const router = express.Router();
const nutritionController = require('../controllers/nutritionController');
const { protect } = require('../middleware/authMiddleware');

router.route('/')
    .get(protect, nutritionController.getMeals)
    .post(protect, nutritionController.addMeal);

router.route('/:id')
    .delete(protect, nutritionController.deleteMeal);

router.post('/estimate', protect, nutritionController.estimateMealMacros);

module.exports = router;
