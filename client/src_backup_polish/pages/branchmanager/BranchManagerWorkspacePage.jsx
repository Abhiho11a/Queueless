import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { useAuth } from '../../context/AuthContext';
import { Loader2 } from 'lucide-react';
import OverviewSection from '../orgworkspace/OverviewSection';
import TeamSection from '../orgworkspace/TeamSection';
import ReportsSection from '../orgworkspace/ReportsSection';

const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: Building2 },
  { key: 'queue', label: 'Queue', icon: Ticket },
  { key: 'team', label: 'Team', icon: Users },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
];

export default function BranchManagerWorkspacePage({ org, analytics, waiting, services, counters, appointments, onToggleCounterStatus }) {
  const [section, setSection] = useState('overview');
  const [counterStatus, setCounterStatus] = useState({});

  const handleSectionChange = (key) => {
    setSection(key);
  };

  useEffect(() => {
    // Initialize counter statuses
    const initializeCounters = async () => {
      const res = await orgWorkspaceApi.getCounters();
      const data = res?.data || [];
      const statuses = {};
      data.forEach((c) => {
        statuses[c._id] = 'WAITING';
      });
      setCounterStatus(statuses);
    };
    initializeCounters();
  }, [org]);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <header className="border-b border-border-default/80 bg-bg-card/80 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Building2 className="w-4 h-4 text-accent-primary" />
            <span className="text-xl font-bold text-text-primary">QueueLess Manager</span>
          </div>
          <nav className="flex items-center gap-2">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = section === s.key;
              return (
                <a
                  key={s.key}
                  href={`/#${s.key}`}
                  className={`text-sm font-medium transition ${active ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary'} block p-2 rounded`}
                >
                  <Icon className="w-4 h-4" /> {s.label}
                </a>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-accent-primary animate-spin" />
          </div>
        )}
        {!loading && section === 'overview' && <OverviewSection analytics={analytics} />}
        {!loading && section === 'queue' && <QueueSection waiting={waiting} services={services} />}
        {!loading && section === 'team' && <TeamSection />}
        {!loading && section === 'reports' && <ReportsSection />}
      </main>
    </div>
  );
}