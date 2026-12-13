import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
} from '../api/notification.api';

const NotificationContext = createContext(null);

// Max toasts shown simultaneously
const MAX_TOASTS = 4;
// Auto-dismiss delay in ms
const TOAST_DURATION = 6000;

export const NotificationProvider = ({ children }) => {
  const { user } = useAuth();
  const { socket, joinRoom, leaveRoom } = useSocket();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const toastTimers = useRef({});

  // ─── Fetch from REST API ──────────────────────────────────────────────────
  const loadNotifications = useCallback(async () => {
    // First-login accounts are gated behind the mandatory password change, so
    // requesting protected resources would only produce a 403.
    if (!user || user.mustChangePassword) return;
    setIsLoading(true);
    try {
      const result = await fetchNotifications({ page: 1, limit: 30 });
      setNotifications(result.data || []);
      setUnreadCount(result.meta?.unreadCount ?? 0);
    } catch (err) {
      console.warn('[Notifications] Failed to load:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const dismissToast = useCallback((toastId) => {
    clearTimeout(toastTimers.current[toastId]);
    delete toastTimers.current[toastId];
    setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
  }, []);

  const addToast = useCallback((notification) => {
    const id = notification._id || Date.now().toString();
    const toast = { ...notification, toastId: id };

    setToasts((prev) => [toast, ...prev].slice(0, MAX_TOASTS));

    clearTimeout(toastTimers.current[id]);
    toastTimers.current[id] = setTimeout(() => {
      dismissToast(id);
    }, TOAST_DURATION);
  }, [dismissToast]);

  useEffect(() => () => {
    Object.values(toastTimers.current).forEach(clearTimeout);
    toastTimers.current = {};
  }, []);

  // ─── Join personal room & listen for real-time events ────────────────────
  useEffect(() => {
    if (!user?._id || !socket) return;

    const userRoom = `user:${user._id}`;
    joinRoom(userRoom);

    const handleNew = ({ notification }) => {
      if (!notification) return;

      // Prepend to list
      setNotifications((prev) => [notification, ...prev].slice(0, 100));
      setUnreadCount((c) => c + 1);

      // Show toast
      addToast(notification);
    };

    socket.on('notification:new', handleNew);
    return () => {
      leaveRoom(userRoom);
      socket.off('notification:new', handleNew);
    };
  }, [user?._id, socket, joinRoom, leaveRoom, addToast]);

  // ─── Load on mount / user change ────────────────────────────────────────
  useEffect(() => {
    if (user && !user.mustChangePassword) loadNotifications();
    else {
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [user, loadNotifications]);

  // ─── Actions ─────────────────────────────────────────────────────────────
  const markRead = useCallback(async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      console.warn('[Notifications] markRead failed:', err.message);
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.warn('[Notifications] markAllRead failed:', err.message);
    }
  }, []);

  const dismiss = useCallback(async (notificationId) => {
    try {
      await deleteNotification(notificationId);
      setNotifications((prev) => prev.filter((n) => n._id !== notificationId));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      console.warn('[Notifications] dismiss failed:', err.message);
    }
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        toasts,
        isLoading,
        loadNotifications,
        markRead,
        markAllRead,
        dismiss,
        dismissToast,
        addToast,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};
