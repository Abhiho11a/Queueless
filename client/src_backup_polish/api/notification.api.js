import axios from 'axios';
import { API_BASE_URL } from '../config';

const API_BASE = `${API_BASE_URL}/notifications`;

const getAuthHeaders = () => {
  const token = localStorage.getItem('queueless_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Fetch notifications for the current user.
 * @param {object} params
 * @param {number} params.page
 * @param {number} params.limit
 * @param {boolean} params.unreadOnly
 */
export const fetchNotifications = async ({ page = 1, limit = 20, unreadOnly = false } = {}) => {
  const { data } = await axios.get(API_BASE, {
    params: { page, limit, unreadOnly },
    headers: getAuthHeaders(),
  });
  return data; // { success, data: [...], meta: { page, limit, total, unreadCount } }
};

/**
 * Mark a single notification as read.
 * @param {string} notificationId
 */
export const markNotificationRead = async (notificationId) => {
  const { data } = await axios.patch(`${API_BASE}/${notificationId}/read`, {}, {
    headers: getAuthHeaders(),
  });
  return data;
};

/**
 * Mark all notifications as read.
 */
export const markAllNotificationsRead = async () => {
  const { data } = await axios.patch(`${API_BASE}/read-all`, {}, {
    headers: getAuthHeaders(),
  });
  return data;
};

/**
 * Delete a notification.
 * @param {string} notificationId
 */
export const deleteNotification = async (notificationId) => {
  const { data } = await axios.delete(`${API_BASE}/${notificationId}`, {
    headers: getAuthHeaders(),
  });
  return data;
};
