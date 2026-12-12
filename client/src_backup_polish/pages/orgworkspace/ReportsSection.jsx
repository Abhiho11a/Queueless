import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { BarChart3, Clock, Users, CheckCircle2, CalendarDays, Layers, AlertTriangle } from 'lucide-react';
import { StatCard, LoadingState, ErrorState } from './OrgWorkspaceUi';

export default function ReportsSection() {
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.getOverview();
      setError(null);
      setAnalytics(res?.data || {});
    } catch (err) {
      setError(err?.message || 'Failed to load analytics.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (analytics === null) return <LoadingState rows={4} />;

  const a = analytics;
  // The backend overview may expose a subset; display only what is present.
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-base font-bold text-text-primary">Organization Reports</h2>
        <p className="text-xs text-text-muted mt-0.5">Live operational summary for your organization scope.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Currently Waiting" value={a.totalWaiting ?? '—'} icon={Users} tint="bg-status-success/10 text-status-success" />
        <StatCard label="Currently Serving" value={a.currentlyServing ?? '—'} icon={Clock} tint="bg-accent-primary/10 text-accent-primary/80" />
        <StatCard label="Completed Today" value={a.completedToday ?? '—'} icon={CheckCircle2} tint="bg-status-success/10 text-status-success" />
        <StatCard label="Appointments Today" value={a.appointmentsToday ?? '—'} icon={CalendarDays} tint="bg-indigo-500/10 text-indigo-400" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard label="Active Services" value={a.activeServices ?? '—'} icon={Layers} tint="bg-accent-primary/10 text-accent-primary/80" />
        <StatCard label="Active Counters" value={a.activeCounters ?? '—'} icon={BarChart3} tint="bg-teal-500/10 text-teal-400" />
        <StatCard label="Avg Wait (min)" value={a.averageWaitMinutes ?? '—'} icon={Clock} tint="bg-warning/10 text-warning/80" />
      </div>

      <section className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-warning" />
          <h3 className="text-sm font-bold text-text-primary">Branch & Historical Reports</h3>
        </div>
        <p className="text-xs text-text-muted">
          Detailed per-branch performance, service utilization, and historical activity reports are
          not yet exposed by the backend analytics API. They are scheduled for the reports module in a
          later phase. Values above are the live organization-wide figures currently available.
        </p>
      </section>
    </div>
  );
}