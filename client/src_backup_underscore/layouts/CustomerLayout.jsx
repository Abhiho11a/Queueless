import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Home,
  Compass,
  Ticket,
  Calendar,
  History,
  LogOut,
  User,
  Bell,
  ChevronDown,
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Home', path: '/customer/dashboard', icon: Home, end: true },
  { label: 'Explore', path: '/directory', icon: Compass },
  { label: 'My Queue', path: '/customer/my-queue', icon: Ticket },
  { label: 'Appointments', path: '/my-appointments', icon: Calendar },
  { label: 'History', path: '/customer/history', icon: History },
];

// Compute active class names for desktop nav items
const desktopNavClasses = {
  default: 'flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition',
  active: 'text-accent-primary border-accent-primary bg-accent-primary/5',
  inactive: 'text-text-muted hover:text-text-primary border-transparent hover:bg-bg-secondary/40',
};

// Compute mobile nav classes
const mobileNavClasses = {
  default: 'flex flex-col items-center gap-1 py-2.5 text-[10px] font-semibold transition',
  active: 'text-accent-primary',
  inactive: 'text-text-muted',
};

export default function CustomerLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const dateLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col selection:bg-accent-primary/20 selection:text-text-primary">
      {/* ─── Persistent Top Header ─────────────────────────── */}
      <header className="border-b border-border-default bg-bg-card/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-accent-primary via-accent-secondary to-text-text-secondary/20 flex items-center justify-center font-black text-sm shrink-0 shadow-lg shadow-accent-primary/15">
              Q
            </div>
            <div className="min-w-0 hidden sm:block">
              <p className="font-bold text-text-primary text-sm leading-tight truncate">
                Hi, {user?.name?.split(' ')[0] || 'there'} 👋
              </p>
              <p className="text-[11px] text-text-muted truncate">{dateLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <NavLink
              to="/customer/my-queue"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span className="hidden md:inline">My Queue</span>
            </NavLink>

            <button className="p-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-muted border border-border-default hover:border-border-soft transition" title="Notifications">
              <Bell className="w-4 h-4" />
            </button>

            <div className="relative group">
              <button className="flex items-center gap-2 p-1.5 rounded-xl bg-bg-card border border-border-default hover:border-border-soft transition">
                <span className="w-7 h-7 rounded-lg bg-accent-primary/20 text-accent-primary/80 flex items-center justify-center text-xs font-bold">
                  {user?.name?.charAt(0)?.toUpperCase() || 'C'}
                </span>
                <ChevronDown className="w-3.5 h_3.5 text-text-muted" />
              </button>
              <div className="absolute right-0 top-full mt-2 w-48 bg-bg-card border border-border-default rounded-2xl p-2 shadow-sm shadow-black/5 z-50">
                <div className="px-3 py-2 border-b border-border-default/70 mb-1">
                  <p className="text-xs font-bold text-text-primary truncate">{user?.name}</p>
                  <p className="text-[11px] text-text-muted truncate">{user?.email}</p>
                </div>
                <button className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-text-muted hover:bg-bg-secondary transition flex items-center gap-2">
                  <User className="w-3.5 h_3.5 text-text-muted" />
                  Profile
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-danger hover:bg-warning/10 transition flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h_3.5" />
                  Log out
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ─── Desktop Nav ─────────────────────────────────── */}
      <nav className="hidden md:block border-t border-border-default">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `${desktopNavClasses.default} ${
                    isActive ? desktopNavClasses.active : desktopNavClasses.inactive
                  }`
                }
              >
                <Icon className="w-4 h_4" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* ─── Content ───────────────────────────────────────── */}
      <main className="flex-1 w-full">
        <Outlet />
      </main>

      {/* ─── Mobile Bottom Nav ─────────────────────────────── */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-border-default bg-bg-card/95 backdrop-blur-xl">
        <div className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `${mobileNavClasses.default} ${
                    isActive ? mobileNavClasses.active : mobileNavClasses.inactive
                  }`
                }
              >
                <Icon className="w-5 h_5" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Spacer so bottom nav never overlaps content on mobile */}
      <div className="md:hidden h-16" />
    </div>
  );
}