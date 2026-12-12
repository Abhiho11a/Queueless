import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { ListMusic, CalendarDays, Monitor, ExternalLink } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState } from './OrgWorkspaceUi';

const TABS = [
  { key: 'queue', label: 'Live Queue', icon: ListMusic },
  { key: 'appointments', label: 'Appointments', icon: CalendarDays },
  { key: 'counters', label: 'Counters', icon: Monitor },
];

export default function OperationsSection() {
  const [tab, setTab] = useState('queue');
  const [services, setServices] = useState(null);
  const [counters, setCounters] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [svcRes, cntRes] = await Promise.all([
        orgWorkspaceApi.getServices(),
        orgWorkspaceApi.getCounters(),
      ]);
      setError(null);
      setServices(svcRes?.data || []);
      setCounters(cntRes?.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load operations data.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 border-b border-border-default">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition ${active ? 'text-brand-600 border-brand-500' : 'text-text-secondary hover:text-text-muted border-transparent'
                }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'queue' && (
        <QueueTab services={services} />
      )}
      {tab === 'appointments' && <AppointmentsTab services={services} />}
      {tab === 'counters' && <CountersTab counters={counters} />}
    </div>
  );
}

function QueueTab({ services }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Live Queue Overview</h2>
          <p className="text-xs text-text-secondary">Services and their live status across your scope.</p>
        </div>
      </div>
      {services === null ? (
        <LoadingState rows={3} />
      ) : services.length === 0 ? (
        <EmptyState message="No services configured." />
      ) : (
        <div className="bg-bg-card/50 border-border-default rounded-2xl divide-y divide-border-border-default/60">
          {services.map((s) => (
            <div key={s._id} className="px-5 py-4 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-text-primary">{s.name}</p>
                  <span className="text-[10px] px-1.5 py-0.5 rounded font-mono text-text-secondary bg-bg-secondary border-border-default">{s.prefix}</span>
                </div>
                <p className="text-xs text-text-secondary">~{s.estimatedDurationMin || 15} min Â· {s.dailyCapacity || 'unlimited'} daily capacity</p>
              </div>
              <Link
                to={`/staff/dashboard`}
                className="flex items-center gap-1.5 text-xs text-brand-600 font-semibold hover:text-brand-600"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Live console
              </Link>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AppointmentsTab() {
  return (
    <section>
      <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 text-center">
        <CalendarDays className="w-8 h-8 text-sky-600 mx-auto mb-2" />
        <h3 className="text-sm font-bold text-text-primary">Appointment Operations</h3>
        <p className="text-xs text-text-secondary mt-2 max-w-md mx-auto">
          Appointment booking and slot management are handled through the staff
          workbench and customer booking flows. Operational appointment actions
          require the corresponding staff/branch assignment.
        </p>
      </div>
    </section>
  );
}

function CountersTab({ counters }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Counters</h2>
          <p className="text-xs text-text-secondary">Counter availability and current status.</p>
        </div>
      </div>
      {counters === null ? (
        <LoadingState rows={3} />
      ) : counters.length === 0 ? (
        <EmptyState message="No counters configured." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {counters.map((c) => (
            <div key={c._id} className="bg-bg-card/50 border-border-default rounded-2xl p-5">
              <div className="flex items-center justify-between mb-2">
                <p className="font-bold text-text-primary">{c.counterNumber}</p>
                <StatusBadge status={c.status} />
              </div>
              <p className="text-[11px] text-text-secondary">
                {c.supportedServiceIds?.length || 0} supported service(s)
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}


