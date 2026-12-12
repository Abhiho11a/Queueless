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
} from 'lucide-react';
import OverviewSection from './OverviewSection';
import OrganizationsSection from './OrganizationsSection';
import InvitationsSection from './InvitationsSection';
import PlatformUsersSection from './PlatformUsersSection';
import AuditLogsSection from './AuditLogsSection';

const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'organizations', label: 'Organizations', icon: Building2 },
  { key: 'invitations', label: 'Invitations', icon: Mail },
  { key: 'users', label: 'Platform Users', icon: Users },
  { key: 'audits', label: 'Audit Logs', icon: ScrollText },
];

export default function SuperAdminDashboardPage() {
  const { user, logout } = useAuth();
  const [section, setSection] = useState('overview');
  const [orgCount, setOrgCount] = useState(null);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border-default/80 bg-bg-card/80 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-bg-card/50 border border-border-default flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-accent-primary" />
            </div>
            <div>
              <h1 className="font-bold text-text-primary text-base leading-tight">Super Admin Workspace</h1>
              <p className="text-[11px] text-text-muted/40 leading-tight">QueueLess Platform Administration</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-text-primary">{user?.name}</p>
              <p className="text-[11px] text-text-muted/40">{user?.email}</p>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-bg-card/80 hover:bg-bg-card/90 text-text-primary text-xs font-medium border border-border-default transition"
            >
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      {/* Section Nav */}
      <nav className="border-b border-border-default/80 bg-bg-card/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.key;
            return (
              <button
                key={s.key}
                onClick={() => setSection(s.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition ${active ? 'text-accent-primary border-accent-primary' : 'text-text-muted hover:text-text-primary border-transparent'}`}
              >
                <Icon className="w-4 h-4" /> {s.label}
                {s.key === 'organizations' && orgCount !== null && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-bg-card text-text-muted">
                    {orgCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {section === 'overview' && <OverviewSection orgCount={orgCount} setOrgCount={setOrgCount} />}
        {section === 'organizations' && <OrganizationsSection />}
        {section === 'invitations' && <InvitationsSection />}
        {section === 'users' && <PlatformUsersSection />}
        {section === 'audits' && <AuditLogsSection />}
      </main>
    </div>
  );
}