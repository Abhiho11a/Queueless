import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import {
  BarChart3,
  Clock,
  Users,
  CheckCircle2,
  CalendarDays,
  Layers,
  Ticket,
  TrendingUp,
  Monitor,
} from 'lucide-react';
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
  const s = a.summary || {};
  const counters = Array.isArray(a.countersBreakdown) ? a.countersBreakdown : [];
  const services = Array.isArray(a.servicesBreakdown) ? a.servicesBreakdown : [];
  const activeCounters = counters.filter((c) => c.status === 'ACTIVE').length;
  const maxServiceVolume = Math.max(1, ...services.map((svc) => svc.totalIssued || 0));

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Organization Reports</h2>
          <p className="text-xs text-text-muted mt-0.5">
            Live operational summary for your organization scope{s.date ? ` · ${s.date}` : ''}.
          </p>
        </div>
        <button
          onClick={load}
          className="px-3.5 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition"
        >
          Refresh
        </button>
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Issued Today" value={s.totalIssued ?? 0} icon={Ticket} tint="bg-brand-100 text-brand-600" />
        <StatCard label="Waiting Now" value={s.totalWaiting ?? 0} icon={Users} tint="bg-warning/10 text-warning" />
        <StatCard label="Served Today" value={s.totalServed ?? 0} icon={CheckCircle2} tint="bg-status-success/10 text-status-success" />
        <StatCard label="Completion Rate" value={`${s.completionRate ?? 0}%`} icon={TrendingUp} tint="bg-indigo-100 text-indigo-600" />
      </div>

      {/* Secondary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        <StatCard label="Appointments" value={s.appointmentCount ?? 0} icon={CalendarDays} tint="bg-accent-primary/10 text-accent-primary" />
        <StatCard label="Walk-ins" value={s.walkInCount ?? 0} icon={Users} tint="bg-teal-100 text-teal-700" />
        <StatCard label="Avg Wait (min)" value={s.avgWaitTimeMinutes ?? 0} icon={Clock} tint="bg-warning/10 text-warning" />
        <StatCard label="Active Counters" value={`${activeCounters}/${counters.length || 0}`} icon={Monitor} tint="bg-status-success/10 text-status-success" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Services breakdown */}
        <section className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-text-primary flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent-primary" /> Service Volume
            </h3>
            <span className="text-[11px] text-text-muted">{services.length} active</span>
          </div>
          {services.length === 0 ? (
            <p className="text-xs text-text-muted py-6 text-center">No services configured yet.</p>
          ) : (
            <ul className="space-y-4">
              {services.slice(0, 8).map((svc) => {
                const pct = Math.round(((svc.totalIssued || 0) / maxServiceVolume) * 100);
                return (
                  <li key={String(svc.serviceId)}>
                    <div className="flex items-center justify-between mb-1.5 gap-3">
                      <span className="text-xs font-semibold text-text-primary truncate">{svc.name}</span>
                      <span className="text-[11px] text-text-muted font-mono whitespace-nowrap">
                        {svc.totalServed || 0}/{svc.totalIssued || 0}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-500 to-indigo-500"
                        style={{ width: `${Math.max(3, pct)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Counters breakdown */}
        <section className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-text-primary flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-brand-600" /> Counter Performance
            </h3>
            <span className="text-[11px] text-text-muted">{counters.length} desks</span>
          </div>
          {counters.length === 0 ? (
            <p className="text-xs text-text-muted py-6 text-center">No counters configured yet.</p>
          ) : (
            <ul className="divide-y divide-border-default">
              {counters.map((c) => (
                <li key={String(c.counterId)} className="flex items-center justify-between py-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full flex-shrink-0 ${
                        c.status === 'ACTIVE'
                          ? 'bg-emerald-500'
                          : c.status === 'PAUSED'
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary truncate">{c.counterNumber}</p>
                      <p className="text-[11px] text-text-muted truncate">{c.staffName || 'Unassigned'}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-text-secondary whitespace-nowrap">
                    {c.servedToday || 0} served
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-2">
          <Clock className="w-4 h-4 text-warning" />
          <h3 className="text-sm font-bold text-text-primary">Branch &amp; Historical Reports</h3>
        </div>
        <p className="text-xs text-text-muted">
          These figures reflect live organization-wide activity for the current operational day. Detailed
          per-branch historical reports are scheduled for a later phase of the reports module.
        </p>
      </section>
    </div>
  );
}
