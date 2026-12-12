import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ShieldCheck,
  LayoutGrid,
  Building2,
  Mail,
  Users,
  ScrollText,
  LogOut,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';
import OverviewSection from './OverviewSection';
import OrganizationsSection from './OrganizationsSection';
import InvitationsSection from './InvitationsSection';
import PlatformUsersSection from './PlatformUsersSection';
import AuditLogsSection from './AuditLogsSection';

const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid, desc: 'Platform health and metrics' },
  { key: 'organizations', label: 'Organizations', icon: Building2, desc: 'Manage tenant organizations' },
  { key: 'invitations', label: 'Invitations', icon: Mail, desc: 'Track and resend invites' },
  { key: 'users', label: 'Platform Users', icon: Users, desc: 'Admins and user accounts' },
  { key: 'audits', label: 'Audit Logs', icon: ScrollText, desc: 'Security and activity trail' },
];

export default function SuperAdminDashboardPage() {
  const { user, logout } = useAuth();
  const [section, setSection] = useState('overview');
  const [orgCount, setOrgCount] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const active = SECTIONS.find((s) => s.key === section) || SECTIONS[0];

  const Nav = ({ onPick }) => (
    <nav className="p-3 space-y-1">
      {SECTIONS.map((s) => {
        const Icon = s.icon;
        const isActive = section === s.key;
        return (
          <button
            key={s.key}
            onClick={() => { setSection(s.key); onPick?.(); }}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
              isActive
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/20'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
            <span className="flex-1 text-left">{s.label}</span>
            {s.key === 'organizations' && orgCount !== null && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {orgCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F6F7FB] text-text-primary">
      <div className="flex min-h-screen">
        <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-border-default">
          <div className="px-5 py-5 border-b border-border-default">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="font-extrabold text-text-primary leading-tight">QueueLess</p>
                <p className="text-[11px] text-text-muted">Super Admin Workspace</p>
              </div>
            </div>
          </div>

          <div className="px-4 pt-5 pb-2">
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-text-muted">Platform</p>
          </div>
          <Nav />
          <div className="flex-1" />

          <div className="p-4 border-t border-border-default">
            <div className="flex items-center gap-3 px-2 py-2 mb-3">
              <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center text-sm font-bold border border-indigo-100">
                {(user?.name || user?.email || 'S').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-text-primary truncate">{user?.name || 'Super Admin'}</p>
                <p className="text-[11px] text-text-muted truncate">{user?.email}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition"
            >
              <LogOut className="w-4 h-4" /> Log out
            </button>
          </div>
        </aside>

        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-slate-900/30" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-white border-r border-border-default flex flex-col shadow-xl">
              <div className="px-5 py-4 border-b border-border-default flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center"><ShieldCheck className="w-4 h-4" /></div>
                  <span className="font-bold">QueueLess Admin</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="p-2 rounded-lg hover:bg-bg-secondary"><X className="w-5 h-5" /></button>
              </div>
              <Nav onPick={() => setMobileOpen(false)} />
              <div className="flex-1" />
              <div className="p-4 border-t border-border-default">
                <button onClick={logout} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700">
                  <LogOut className="w-4 h-4" /> Log out
                </button>
              </div>
            </aside>
          </div>
        )}

        <div className="flex-1 lg:pl-72 min-w-0">
          <header className="sticky top-0 z-30 bg-[#F6F7FB]/85 backdrop-blur border-b border-border-default">
            <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-white border border-transparent hover:border-border-default">
                  <Menu className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-text-muted mb-0.5">
                    <span>Platform</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span className="text-text-secondary font-medium">{active.label}</span>
                  </div>
                  <h1 className="text-lg sm:text-xl font-bold text-text-primary truncate">{active.label}</h1>
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-3">
                <div className="text-right">
                  <p className="text-sm font-semibold text-text-primary">{user?.name || 'Super Admin'}</p>
                  <p className="text-[11px] text-text-muted">{user?.email}</p>
                </div>
                <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center text-sm font-bold">
                  {(user?.name || user?.email || 'S').charAt(0).toUpperCase()}
                </div>
              </div>
            </div>
          </header>

          <main className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <div className="mb-6">
              <p className="text-sm text-text-muted">{active.desc}</p>
            </div>
            <div className="min-w-0">
              {section === 'overview' && <OverviewSection orgCount={orgCount} setOrgCount={setOrgCount} />}
              {section === 'organizations' && <OrganizationsSection />}
              {section === 'invitations' && <InvitationsSection />}
              {section === 'users' && <PlatformUsersSection />}
              {section === 'audits' && <AuditLogsSection />}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
