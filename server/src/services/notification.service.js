const Notification = require('../models/Notification');

/**
 * Notification Service
 * Handles creation, retrieval, and lifecycle management of notifications.
 */

/**
 * Create a new notification and return it.
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.type
 * @param {string} params.title
 * @param {string} params.message
 * @param {object} [params.metadata]
 * @returns {Promise<Notification>}
 */
const createNotification = async ({ userId, type, title, message, metadata = {} }) => {
  const notification = await Notification.create({
    userId,
    type,
    title,
    message,
    metadata,
  });
  return notification;
};

/**
 * Get paginated notifications for a user (most-recent first).
 * @param {string} userId
 * @param {object} options
 * @param {number} options.page
 * @param {number} options.limit
 * @param {boolean|null} options.unreadOnly
 * @returns {Promise<{ notifications: Notification[], total: number, unreadCount: number }>}
 */
const getNotificationsForUser = async (userId, { page = 1, limit = 20, unreadOnly = false } = {}) => {
  const filter = { userId };
  if (unreadOnly) filter.isRead = false;

  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, isRead: false }),
  ]);

  return { notifications, total, unreadCount };
};

/**
 * Mark a single notification as read.
 * @param {string} notificationId
 * @param {string} userId  – ensures ownership
 * @returns {Promise<Notification|null>}
 */
const markAsRead = async (notificationId, userId) => {
  return Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { isRead: true } },
    { new: true }
  );
};

/**
 * Mark ALL unread notifications as read for a user.
 * @param {string} userId
 * @returns {Promise<number>} Number of docs modified
 */
const markAllAsRead = async (userId) => {
  const result = await Notification.updateMany(
    { userId, isRead: false },
    { $set: { isRead: true } }
  );
  return result.modifiedCount;
};

/**
 * Delete a single notification (user-initiated dismiss).
 * @param {string} notificationId
 * @param {string} userId
 * @returns {Promise<boolean>}
 */
const deleteNotification = async (notificationId, userId) => {
  const result = await Notification.deleteOne({ _id: notificationId, userId });
  return result.deletedCount === 1;
};

/**
 * Utility: Create a notification AND emit a socket event to the user's personal room.
 * Always call this instead of `createNotification` when you want real-time delivery.
 *
 * @param {object} params - same as createNotification
 * @param {object} io - Socket.IO server instance (optional, won't fail if absent)
 */
const createAndEmitNotification = async (params, io) => {
  const notification = await createNotification(params);

  if (io) {
    try {
      const userRoom = `user:${params.userId}`;
      io.to(userRoom).emit('notification:new', {
        notification,
        timestamp: new Date().toISOString(),
      });
      console.log(`[Notifications] Emitted to room ${userRoom}: ${params.title}`);
    } catch (err) {
      console.warn('[Notifications] Failed to emit socket event:', err.message);
    }
  }

  return notification;
};

module.exports = {
  createNotification,
  getNotificationsForUser,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  createAndEmitNotification,
};
