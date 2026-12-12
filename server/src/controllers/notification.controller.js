const notificationService = require('../services/notification.service');
const { ApiResponse, AppError } = require('../utils/apiResponse');

/**
 * GET /api/notifications
 * Fetch paginated notifications for the authenticated user.
 */
const getMyNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);
    const unreadOnly = req.query.unreadOnly === 'true';

    const result = await notificationService.getNotificationsForUser(userId, {
      page,
      limit,
      unreadOnly,
    });

    return res.status(200).json({
      success: true,
      data: result.notifications,
      meta: {
        page,
        limit,
        total: result.total,
        unreadCount: result.unreadCount,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/:id/read
 * Mark a single notification as read.
 */
const markNotificationRead = async (req, res, next) => {
  try {
    const notification = await notificationService.markAsRead(req.params.id, req.user.id);
    if (!notification) {
      return next(new AppError('Notification not found', 404));
    }
    return ApiResponse.success(res, 200, 'Notification marked as read', notification);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/notifications/read-all
 * Mark all notifications as read for the current user.
 */
const markAllNotificationsRead = async (req, res, next) => {
  try {
    const count = await notificationService.markAllAsRead(req.user.id);
    return ApiResponse.success(res, 200, `${count} notifications marked as read`, { count });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/notifications/:id
 * Delete a specific notification (user dismiss).
 */
const deleteNotification = async (req, res, next) => {
  try {
    const deleted = await notificationService.deleteNotification(req.params.id, req.user.id);
    if (!deleted) {
      return next(new AppError('Notification not found', 404));
    }
    return ApiResponse.success(res, 200, 'Notification deleted');
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
};
