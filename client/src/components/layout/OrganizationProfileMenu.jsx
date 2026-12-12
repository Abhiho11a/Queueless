import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LogOut,
  Building2,
  ChevronDown,
  Sliders,
  LayoutDashboard,
} from 'lucide-react';
import NotificationBell from '../common/NotificationBell';

/**
 * OrganizationProfileMenu â€” top-right header controls.
 *
 * Shows organization identity, admin name/email, avatar initials, and a
 * profile dropdown with logout. Notifications are included only because the
 * app already has a NotificationContext/NotificationBell implementation.
 */
export default function OrganizationProfileMenu({ org, role }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const handleLogout = () => {
    if (window.location.pathname.startsWith('/workspace')) {
      localStorage.removeItem('queueless_workspace');
      localStorage.removeItem('queueless_workspace_membership_id');
    }
    logout();
    navigate('/login');
    setDropdownOpen(false);
  };

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'U';

  return (
    <div className="flex items-center gap-2 sm:gap-4 min-w-0">
      {/* Notifications â€” existing functionality is preserved */}
      <NotificationBell />

      {/* Organization context + user profile */}
      <div className="hidden md:flex items-center gap-3 px-2.5 lg:px-3 py-1.5 rounded-xl bg-bg-card/60 border border-border-default/60 min-w-0 max-w-full">
        <div className="hidden lg:flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-brand-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
            <Building2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-text-primary truncate max-w-[140px]">
              {org?.name || user?.organizationName || 'Organization'}
            </p>
            <p className="text-[10px] text-text-secondary truncate max-w-[140px]">
              {role?.replaceAll('_', ' ') || user?.role || 'Admin'}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="flex items-center gap-2 min-w-0"
          onClick={() => setDropdownOpen(!dropdownOpen)}
          aria-label="Open profile menu"
        >
          <div className="hidden xl:flex flex-col items-end text-right min-w-0">
            <p className="text-xs font-bold text-text-primary truncate max-w-[160px]">{user?.name}</p>
            <p className="text-[10px] text-text-secondary truncate max-w-[160px]">{user?.email}</p>
          </div>
          <div className="w-8 h-8 rounded-full bg-brand-600 flex items-center justify-center text-xs font-bold text-white border border-white/10 flex-shrink-0">
            {initials}
          </div>
          <ChevronDown className="w-3 h-3 text-text-secondary flex-shrink-0" />
        </button>
      </div>

      {/* Mobile user button */}
      <div className="md:hidden p-2 rounded-lg bg-bg-card/80 text-text-secondary border-border-default/60 hover:bg-bg-secondary/50 hover:text-text-primary transition">
        <button onClick={() => setDropdownOpen(!dropdownOpen)} className="flex items-center gap-2">
          <span className="text-xs font-bold text-text-primary">{initials}</span>
        </button>
      </div>

      {/* Profile dropdown */}
      {dropdownOpen && (
        <div className="absolute right-0 mt-2 w-48 bg-bg-card border-border-default rounded-xl shadow-lg p-2 z-50 animate-in fade-in zoom-in duration-100">
          <div className="px-3 py-2 border-b border-border-default">
            <p className="text-xs font-bold text-text-primary">{user?.name}</p>
            <p className="text-[10px] text-text-secondary truncate">{user?.email}</p>
          </div>
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-text-secondary">Account</div>
          <Link
            to="/admin/settings"
            onClick={() => setDropdownOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-bg-secondary hover:text-text-primary rounded-lg transition"
          >
            <Sliders className="w-4 h-4 text-text-secondary" />
            <span>Organization Settings</span>
          </Link>
          <Link
            to="/admin/dashboard"
            onClick={() => setDropdownOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:bg-bg-secondary hover:text-text-primary rounded-lg transition"
          >
            <LayoutDashboard className="w-4 h-4 text-text-secondary" />
            <span>Dashboard</span>
          </Link>
          <div className="px-3 py-1 border-t border-border-default text-[10px] font-bold uppercase tracking-wider text-text-secondary">Danger Zone</div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2 text-sm text-rose-600 hover:bg-rose-500/10 rounded-lg transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}




