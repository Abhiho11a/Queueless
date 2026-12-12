import React, { useState, useEffect } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { Loader2, Building2, Ticket, Users, BarChart3, ListMusic } from 'lucide-react';
import OverviewSection from '../orgworkspace/OverviewSection';
import TeamSection from '../orgworkspace/TeamSection';
import ReportsSection from '../orgworkspace/ReportsSection';

const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: Building2 },
  { key: 'queue', label: 'Queue', icon: Ticket },
  { key: 'team', label: 'Team', icon: Users },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
];

function QueueSection({ waiting, services }) {
  const queue = Array.isArray(waiting) ? waiting : [];
  const serviceList = Array.isArray(services) ? services : [];
  return (
    <div className="space-y-6">
      <div className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
        <h2 className="text-base font-bold text-text-primary flex items-center gap-2 mb-4">
          <ListMusic className="w-4 h-4 text-brand-600" /> Live Queue
        </h2>
        {queue.length === 0 ? (
          <p className="text-xs text-text-secondary py-6 text-center">No customers waiting right now.</p>
        ) : (
          <ul className="divide-y divide-border-default">
            {queue.map((entry, i) => (
              <li key={entry?._id || i} className="flex items-center justify-between py-3 text-sm">
                <span className="font-semibold text-text-primary">
                  {entry?.tokenNumber || entry?.token || `#${i + 1}`}
                </span>
                <span className="text-text-secondary text-xs">{entry?.serviceName || entry?.status || 'Waiting'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
        <h2 className="text-base font-bold text-text-primary mb-4">Services</h2>
        {serviceList.length === 0 ? (
          <p className="text-xs text-text-secondary py-4 text-center">No services configured.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {serviceList.map((s, i) => (
              <span key={s?._id || i} className="text-[11px] font-semibold px-3 py-1.5 rounded-full bg-brand-100 text-brand-700 border border-brand-200">
                {s?.name || 'Service'}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function BranchManagerWorkspacePage({ org, analytics, waiting, services }) {
  const [section, setSection] = useState('overview');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        await orgWorkspaceApi.getCounters();
      } catch {
        /* ignore — overview surfaces its own errors */
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    initialize();
    return () => { cancelled = true; };
  }, [org]);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <header className="border-b border-border-default/80 bg-bg-card/80 sticky top-0 z-50 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <Building2 className="w-4 h-4 text-accent-primary" />
            <span className="text-xl font-bold text-text-primary">QueueLess Manager</span>
          </div>
          <nav className="flex items-center gap-1 sm:gap-2 flex-wrap">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = section === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSection(s.key)}
                  className={`flex items-center gap-1.5 text-sm font-medium transition px-3 py-2 rounded-lg ${
                    active ? 'bg-brand-100 text-brand-700' : 'text-text-secondary hover:text-text-primary hover:bg-bg-secondary'
                  }`}
                >
                  <Icon className="w-4 h-4" /> {s.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-accent-primary animate-spin" />
          </div>
        ) : (
          <>
            {section === 'overview' && <OverviewSection org={org} analytics={analytics} />}
            {section === 'queue' && <QueueSection waiting={waiting} services={services} />}
            {section === 'team' && <TeamSection />}
            {section === 'reports' && <ReportsSection />}
          </>
        )}
      </main>
    </div>
  );
}
