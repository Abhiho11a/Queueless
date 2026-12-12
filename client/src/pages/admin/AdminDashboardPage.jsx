import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import {
  Building2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Users,
  Clock,
  TrendingUp,
  Monitor,
  QrCode,
  Layers,
  ArrowRight,
  RefreshCw,
  Activity,
} from 'lucide-react';

const toList = (res) => {
  const d = res?.data;
  if (Array.isArray(d)) return d;
  return d?.counters || d?.items || d?.list || [];
};

export default function AdminDashboardPage() {
  const [org, setOrg] = useState(null);
  const [counters, setCounters] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const orgRes = await orgWorkspaceApi.getMyOrganization();
      const orgData = orgRes?.data?.organization || orgRes?.data || null;
      setOrg(orgData);
    } catch (err) {
      // 400 / 404 => admin has no organization yet -> onboarding
      const status = err?.status || err?.response?.status;
      if (status === 400 || status === 404) {
        setNeedsOnboarding(true);
      } else {
        setError(err?.message || 'Failed to load organization');
      }
      setLoading(false);
      return;
    }

    const [counterRes, analyticsRes] = await Promise.allSettled([
      orgWorkspaceApi.getCounters(),
      orgWorkspaceApi.getOverview(),
    ]);
    if (counterRes.status === 'fulfilled') setCounters(toList(counterRes.value));
    if (analyticsRes.status === 'fulfilled') setAnalytics(analyticsRes.value?.data || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ------------------------------------------------------------ Loading ----
  if (loading) {
    return (
      <div className="">
        <div className="flex items-center gap-3 text-text-secondary">
          <Loader2 className="w-5 h-5 animate-spin text-brand-600" />
          <span className="text-sm font-medium">Loading your workspace…</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 mt-8">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------- Error / no org ----
  if (error && !org) {
    return (
      <div className="max-w-2xl">
        <div className="bg-white border border-border-default rounded-2xl p-6 sm:p-8 shadow-soft">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-text-primary">Workspace unavailable</h1>
              <p className="text-sm text-text-muted mt-1">{error}</p>
              <button onClick={load} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
                <RefreshCw className="w-4 h-4" /> Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------- Data ----
  const summary = analytics?.summary || {};
  const countersBreakdown = analytics?.countersBreakdown || [];
  const servicesBreakdown = analytics?.servicesBreakdown || [];
  const hourly = analytics?.hourlyDistribution || [];
  const activeCounters = counters.filter((c) => c.status === 'ACTIVE').length;

  const kpis = [
    { title: "Today's Volume", value: summary.totalIssued ?? 0, sub: `${summary.totalServed ?? 0} served`, icon: Users, tint: 'bg-brand-100 text-brand-600' },
    { title: 'Currently Waiting', value: summary.totalWaiting ?? 0, sub: `${summary.walkInCount ?? 0} walk-ins`, icon: Clock, tint: 'bg-amber-100 text-amber-700' },
    { title: 'Avg Wait Time', value: `${summary.avgWaitTimeMinutes ?? 0}m`, sub: `${summary.avgServiceTimeMinutes ?? 0}m service`, icon: TrendingUp, tint: 'bg-indigo-100 text-indigo-600' },
    { title: 'Active Counters', value: activeCounters, sub: `${counters.length} total desks`, icon: Monitor, tint: 'bg-emerald-100 text-emerald-700' },
  ];

  const maxHourly = Math.max(1, ...hourly.map((h) => (h.issued ?? 0) + (h.served ?? 0)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border-default">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary">
              {org?.name || 'Executive Dashboard'}
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 border border-brand-200">
              {org?.industryType || 'ENTERPRISE'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary">
            Real-time queue operations, customer velocity, and facility telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <button
            onClick={load}
            className="p-2.5 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-secondary border border-border-default transition"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <Link
            to="/admin/qr"
            className="px-3.5 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-bold border border-border-default hover:border-border-soft transition flex items-center gap-2"
          >
            <QrCode className="w-4 h-4" /> QR Desk
          </Link>
          <Link
            to="/staff/dashboard"
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-lg shadow-emerald-600/25 transition flex items-center gap-2"
          >
            <Monitor className="w-4 h-4" /> Staff Console
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs flex items-center gap-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
        {kpis.map(({ title, value, sub, icon: Icon, tint }) => (
          <div key={title} className="bg-bg-card border border-border-default rounded-2xl p-5 shadow-soft hover:shadow-elevated transition-shadow">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-text-secondary">{title}</span>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>
                <Icon className="w-5 h-5" />
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight">{value}</div>
            <span className="text-[11px] text-text-muted mt-1 inline-block">{sub}</span>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { to: '/admin/counters', label: 'Manage Counters', desc: 'Desks, staff & categories', icon: Monitor, tint: 'bg-brand-100 text-brand-600' },
          { to: '/admin/services', label: 'Services', desc: 'Configure service desks', icon: Layers, tint: 'bg-indigo-100 text-indigo-600' },
          { to: '/admin/staff', label: 'Team & Staff', desc: 'Invite & assign operators', icon: Users, tint: 'bg-emerald-100 text-emerald-700' },
        ].map(({ to, label, desc, icon: Icon, tint }) => (
          <Link
            key={to}
            to={to}
            className="group flex items-center gap-4 bg-bg-card border border-border-default rounded-2xl p-4 hover:border-brand-300 hover:shadow-elevated transition-all"
          >
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${tint}`}>
              <Icon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-text-primary">{label}</p>
              <p className="text-[11px] text-text-muted truncate">{desc}</p>
            </div>
            <ArrowRight className="w-4 h-4 text-text-muted ml-auto group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
          </Link>
        ))}
      </div>

      {/* Counters + Services */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Monitor className="w-4 h-4 text-brand-600" /> Counter Performance
            </h2>
            <Link to="/admin/counters" className="text-[11px] font-semibold text-brand-600 hover:text-brand-700">View all</Link>
          </div>
          {countersBreakdown.length === 0 ? (
            <p className="text-xs text-text-secondary py-6 text-center">No counter activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border-default">
              {countersBreakdown.slice(0, 6).map((c) => (
                <li key={String(c.counterId)} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${c.status === 'ACTIVE' ? 'bg-emerald-500' : c.status === 'PAUSED' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary truncate">{c.counterNumber}</p>
                      <p className="text-[11px] text-text-muted truncate">{c.staffName || 'Unassigned'}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-text-secondary">{c.servedToday ?? 0} served</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" /> Service Breakdown
            </h2>
            <Link to="/admin/services" className="text-[11px] font-semibold text-brand-600 hover:text-brand-700">Manage</Link>
          </div>
          {servicesBreakdown.length === 0 ? (
            <p className="text-xs text-text-secondary py-6 text-center">No services configured yet.</p>
          ) : (
            <ul className="space-y-4">
              {servicesBreakdown.slice(0, 6).map((s) => {
                const pct = s.totalIssued > 0 ? Math.round((s.totalServed / s.totalIssued) * 100) : 0;
                return (
                  <li key={String(s.serviceId)}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-text-primary truncate">{s.name}</span>
                      <span className="text-[11px] text-text-muted font-mono">{s.totalIssued} issued</span>
                    </div>
                    <div className="h-2 rounded-full bg-bg-secondary overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-indigo-500" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Hourly distribution */}
      {hourly.length > 0 && (
        <section className="bg-bg-card border border-border-default rounded-2xl p-6 shadow-soft">
          <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-brand-600" /> Hourly Traffic
          </h2>
          <div className="flex items-end gap-1 h-32" aria-label="Hourly traffic chart">
            {hourly.map((h, i) => {
              const issued = h.issued ?? 0;
              const served = h.served ?? 0;
              const val = issued + served;
              const label = h.hour || `${String(i + 8).padStart(2, '0')}:00`;
              return (
                <div
                  key={label}
                  className="flex-1 flex flex-col items-center justify-end gap-1 group"
                  title={`${label} — ${issued} joined · ${served} served`}
                >
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-brand-500 to-indigo-400 opacity-80 group-hover:opacity-100 transition-opacity"
                    style={{ height: `${Math.max(3, (val / maxHourly) * 100)}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] text-text-muted mt-2">
            <span>{hourly[0]?.hour || '08:00'}</span>
            <span>{hourly[hourly.length - 1]?.hour || '19:00'}</span>
          </div>
        </section>
      )}

      {/* Footer status */}
      <div className="flex items-center gap-2 text-[11px] text-text-muted">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
        Live telemetry synced from queue operations.
      </div>
    </div>
  );
}
