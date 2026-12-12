const express = require('express');
const {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
} = require('../controllers/notification.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

// All notification routes require authentication
router.use(authenticate);

// GET  /api/notifications          → list my notifications
router.get('/', getMyNotifications);

// PATCH /api/notifications/read-all → mark all as read  (must come BEFORE /:id)
router.patch('/read-all', markAllNotificationsRead);

// PATCH /api/notifications/:id/read → mark one as read
router.patch('/:id/read', markNotificationRead);

// DELETE /api/notifications/:id    → dismiss/delete one
router.delete('/:id', deleteNotification);

module.exports = router;
