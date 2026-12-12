import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { organizationApi } from '../api/organization.api';
import {
  LayoutDashboard,
  Layers,
  Monitor,
  Users,
  QrCode,
  Sliders,
  Radio,
  LogOut,
  ExternalLink,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [org, setOrg] = useState(null);

  useEffect(() => {
    const fetchOrg = async () => {
      try {
        const res = await organizationApi.getMyOrg();
        setOrg(res.data?.organization || null);
      } catch (err) {
        console.warn('[AdminLayout] Could not load organization', err);
      }
    };
    fetchOrg();
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { name: 'Executive Overview', path: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Services & Desks', path: '/admin/services', icon: Layers },
    { name: 'Counters', path: '/admin/counters', icon: Monitor },
    { name: 'Staff Management', path: '/admin/staff', icon: Users },
    { name: 'QR Desk & Kiosks', path: '/admin/qr', icon: QrCode },
    { name: 'Settings & Branding', path: '/admin/settings', icon: Sliders },
  ];

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col md:flex-row">
      {/* Sidebar for Desktop */}
      <aside className="hidden md:flex flex-col w-64 border-r border-border-default bg-bg-card/60 backdrop-blur sticky top-0 h-screen z-20">
        {/* Brand & Organization */}
        <div className="p-6 border-b border-border-default/80">
          <Link to="/admin/dashboard" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent-primary via-accent-secondary to-text-text-secondary/20 flex items-center justify-center font-black text-white text-lg shadow-lg shadow-accent-primary/15 group-hover:scale-105 transition-transform">
              Q
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-black text-text-primary tracking-tight">QueueLess</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent-primary/20 text-accent-primary border border-accent-primary/30">
                  ADMIN
                </span>
              </div>
              <p className="text-[11px] text-text-muted truncate">
                {org?.name || 'Organization Admin'}
              </p>
            </div>
          </Link>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted px-3 mb-2">
            Operations Control
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/admin/dashboard'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/30 shadow-sm shadow-accent-primary/10'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/50'
                  }`
                }
              >
              <Icon className="w-4 h-4" />
              <span>{item.name}</span>
            </NavLink>
            );
          })}

          <div className="pt-6 text-[10px] font-bold uppercase tracking-wider text-text-muted px-3 mb-2">
            Operational Shortcuts
          </div>
          <Link
            to="/staff/dashboard"
            className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-text-muted hover:text-success/60 hover:bg-success/5 border border-transparent hover:border-success/20 transition-all duration-200"
          >
            <div className="flex items-center gap-3">
              <Radio className="w-4 h-4 text-success" />
              <span>Live Staff Console</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>

          {org?.slug && (
            <Link
              to={`/org/${org.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-text-muted hover:text-accent-primary hover:bg-accent-primary/5 border border-transparent hover:border-accent-primary/20 transition-all duration-200"
            >
              <div className="flex items-center gap-3">
                <ExternalLink className="w-4 h-4 text-accent-primary" />
                <span>Public Org Page</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </nav>

        {/* User Card & Logout */}
        <div className="p-4 border-t border-border-default/80 bg-bg-card/40">
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1 mr-2">
              <p className="text-xs font-bold text-text-primary truncate">{user?.name}</p>
              <p className="text-[11px] text-text-muted truncate">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="p-2 rounded-lg bg-bg-card/80 hover:bg-warning/5 text-text-muted hover:text-danger border border-border-default/60 hover:border-danger/30 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-border-default bg-bg-card/90 backdrop-blur sticky top-0 z-30">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-accent-primary flex items-center justify-center font-bold text-white text-sm">
            Q
          </div>
          <span className="font-bold text-text-primary text-sm">QueueLess Admin</span>
        </div>
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 rounded-lg bg-bg-card text-text-muted border border-border-default"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 top-[57px] bg-bg-primary/95 backdrop-blur z-20 p-6 flex flex-col justify-between overflow-y-auto">
          <nav className="space-y-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/admin/dashboard'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition ${
                      isActive
                        ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/30'
                        : 'text-text-muted hover:bg-bg-secondary/50'
                    }`
                  }
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.name}</span>
                </NavLink>
              );
            })}
            <div className="pt-4 border-t border-border-default space-y-2">
              <Link
                to="/staff/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold text-success bg-success/5 border border-success/20"
              >
                <Radio className="w-5 h-5" />
                <span>Live Staff Console</span>
              </Link>
            </div>
          </nav>
          <div className="pt-6 border-t border-border-default flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-text-primary">{user?.name}</p>
              <p className="text-xs text-text-muted">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl bg-warning/5 text-danger border border-danger/30 text-xs font-bold"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto bg-bg-primary">
        <Outlet />
      </main>
    </div>
  );
}