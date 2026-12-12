const express = require('express');
const { getDashboardStats, getUpcomingAppointments, getActiveQueue } = require('../controllers/customer.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// All customer routes require authentication and scope to req.user.id
router.use(authenticate);

router.get('/dashboard/stats', getDashboardStats);
router.get('/dashboard/upcoming', getUpcomingAppointments);
router.get('/active-queue', getActiveQueue);

module.exports = router;
