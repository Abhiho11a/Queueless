import React, { useState, useRef, useEffect } from 'react';
import { useNotifications } from '../../context/NotificationContext';

// Lightweight relative-time formatter (replaces date-fns formatDistanceToNow,
// which is not installed as a dependency). Returns strings like "just now",
// "5m ago", "2h ago", "3d ago".
const formatRelativeTime = (iso) => {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffMs = Date.now() - then;
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(iso).toLocaleDateString();
};

// ─── Icon helpers (inline SVG, no extra dep) ──────────────────────────────
const BellIcon = ({ hasUnread }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill={hasUnread ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.8"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
    />
  </svg>
);

const typeConfig = {
  TICKET_CALLED: { icon: '📢', color: '#6366f1', bg: 'rgba(99,102,241,0.12)' },
  QUEUE_POSITION: { icon: '🔢', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  TICKET_COMPLETED: { icon: '✅', color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  TICKET_SKIPPED: { icon: '⚠️', color: '#f97316', bg: 'rgba(249,115,22,0.12)' },
  TICKET_NO_SHOW: { icon: '❌', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
  APPOINTMENT_BOOKED: { icon: '📅', color: '#8b5cf6', bg: 'rgba(139,92,246,0.12)' },
  APPOINTMENT_REMINDER: { icon: '⏰', color: '#ec4899', bg: 'rgba(236,72,153,0.12)' },
  SYSTEM: { icon: '🔔', color: '#64748b', bg: 'rgba(100,116,139,0.12)' },
};

const NotificationItem = ({ notification, onRead, onDismiss }) => {
  const cfg = typeConfig[notification.type] || typeConfig.SYSTEM;
  const timeAgo = notification.createdAt ? formatRelativeTime(notification.createdAt) : '';

  return (
    <div
      className={`notification-item ${!notification.isRead ? 'unread' : ''}`}
      style={{ '--accent': cfg.color, '--accent-bg': cfg.bg }}
      onClick={() => !notification.isRead && onRead(notification._id)}
    >
      <div className="notif-icon-wrap">{cfg.icon}</div>
      <div className="notif-body">
        <p className="notif-title">{notification.title}</p>
        <p className="notif-msg">{notification.message}</p>
        <span className="notif-time">{timeAgo}</span>
      </div>
      <button
        className="notif-dismiss"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss(notification._id);
        }}
        title="Dismiss"
      >
        ×
      </button>
    </div>
  );
};

export default function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead, dismiss, isLoading, loadNotifications } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleOpen = () => {
    setOpen((v) => !v);
    if (!open) loadNotifications();
  };

  return (
    <>
      <style>{notifStyles}</style>
      <div className="notif-bell-wrap" ref={panelRef}>
        {/* Bell button */}
        <button
          id="notification-bell-btn"
          className={`notif-bell-btn ${open ? 'active' : ''}`}
          onClick={handleOpen}
          aria-label="Notifications"
        >
          <BellIcon hasUnread={unreadCount > 0} />
          {unreadCount > 0 && (
            <span className="notif-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </button>

        {/* Dropdown panel */}
        {open && (
          <div className="notif-panel" role="dialog" aria-label="Notifications panel">
            {/* Header */}
            <div className="notif-panel-header">
              <span className="notif-panel-title">
                Notifications
                {unreadCount > 0 && <span className="notif-header-badge">{unreadCount} new</span>}
              </span>
              {unreadCount > 0 && (
                <button className="notif-mark-all" onClick={markAllRead}>
                  Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="notif-list" id="notification-list">
              {isLoading ? (
                <div className="notif-empty">
                  <div className="notif-spinner" />
                  <span>Loading…</span>
                </div>
              ) : notifications.length === 0 ? (
                <div className="notif-empty">
                  <span style={{ fontSize: 32 }}>🔕</span>
                  <p>No notifications yet</p>
                  <span className="notif-empty-sub">You're all caught up!</span>
                </div>
              ) : (
                notifications.map((n) => (
                  <NotificationItem
                    key={n._id}
                    notification={n}
                    onRead={markRead}
                    onDismiss={dismiss}
                  />
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ─── Scoped CSS ────────────────────────────────────────────────────────────
const notifStyles = `
.notif-bell-wrap {
  position: relative;
  display: inline-flex;
}

.notif-bell-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.09);
  color: #94a3b8;
  cursor: pointer;
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.notif-bell-btn:hover,
.notif-bell-btn.active {
  background: rgba(99,102,241,0.15);
  color: #a5b4fc;
  border-color: rgba(99,102,241,0.35);
}
.notif-bell-btn:hover { transform: scale(1.06); }

.notif-badge {
  position: absolute;
  top: -5px; right: -5px;
  min-width: 18px; height: 18px;
  border-radius: 9px;
  background: #ef4444;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  border: 2px solid #0f172a;
  animation: badge-pop 0.25s cubic-bezier(0.34,1.56,0.64,1);
}
@keyframes badge-pop {
  from { transform: scale(0); }
  to   { transform: scale(1); }
}

/* Panel */
.notif-panel {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: 360px;
  max-height: 520px;
  background: #1a2236;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(0,0,0,0.55), 0 4px 16px rgba(0,0,0,0.4);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  z-index: 9999;
  animation: panel-drop 0.22s cubic-bezier(0.34,1.56,0.64,1);
}
@keyframes panel-drop {
  from { opacity:0; transform: translateY(-10px) scale(0.97); }
  to   { opacity:1; transform: translateY(0) scale(1); }
}

.notif-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 12px;
  border-bottom: 1px solid rgba(255,255,255,0.07);
  flex-shrink: 0;
}
.notif-panel-title {
  font-size: 14px;
  font-weight: 700;
  color: #f1f5f9;
  display: flex;
  align-items: center;
  gap: 8px;
}
.notif-header-badge {
  background: rgba(99,102,241,0.2);
  color: #a5b4fc;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 20px;
  border: 1px solid rgba(99,102,241,0.3);
}
.notif-mark-all {
  font-size: 12px;
  color: #818cf8;
  background: none;
  border: none;
  cursor: pointer;
  font-weight: 600;
  transition: color 0.15s;
  padding: 0;
}
.notif-mark-all:hover { color: #a5b4fc; }

.notif-list {
  overflow-y: auto;
  flex: 1;
  padding: 8px 0;
}
.notif-list::-webkit-scrollbar { width: 4px; }
.notif-list::-webkit-scrollbar-track { background: transparent; }
.notif-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }

/* Notification Item */
.notification-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 18px;
  cursor: pointer;
  transition: background 0.15s;
  border-left: 3px solid transparent;
  position: relative;
}
.notification-item:hover { background: rgba(255,255,255,0.04); }
.notification-item.unread {
  background: var(--accent-bg);
  border-left-color: var(--accent);
}

.notif-icon-wrap {
  font-size: 20px;
  line-height: 1;
  flex-shrink: 0;
  margin-top: 2px;
}
.notif-body { flex: 1; min-width: 0; }
.notif-title {
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
  margin: 0 0 3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.notification-item.unread .notif-title { color: #f8fafc; }
.notif-msg {
  font-size: 12px;
  color: #94a3b8;
  margin: 0 0 5px;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.notif-time {
  font-size: 11px;
  color: #475569;
  font-weight: 500;
}
.notif-dismiss {
  position: absolute;
  top: 10px; right: 12px;
  background: none;
  border: none;
  color: #475569;
  font-size: 16px;
  cursor: pointer;
  line-height: 1;
  padding: 0;
  opacity: 0;
  transition: opacity 0.15s, color 0.15s;
}
.notification-item:hover .notif-dismiss { opacity: 1; }
.notif-dismiss:hover { color: #ef4444; }

/* Empty state */
.notif-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 24px;
  color: #64748b;
  text-align: center;
}
.notif-empty p { margin: 0; font-size: 14px; font-weight: 600; color: #94a3b8; }
.notif-empty-sub { font-size: 12px; }

/* Spinner */
.notif-spinner {
  width: 24px; height: 24px;
  border-radius: 50%;
  border: 3px solid rgba(255,255,255,0.1);
  border-top-color: #6366f1;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
`;
