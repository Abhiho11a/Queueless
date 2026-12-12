import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { organizationApi } from '../../api/organization.api';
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
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [creatingOrg, setCreatingOrg] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNeedsOnboarding(false);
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

  const handleCreateOrg = async (e) => {
    e.preventDefault();
    try {
      setCreatingOrg(true);
      setError(null);
      await organizationApi.create({
        name: e.target.orgName.value.trim(),
        slug: e.target.orgSlug.value.trim().toLowerCase(),
      });
      setCreatingOrg(false);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to create organization');
      setCreatingOrg(false);
    }
  };

  // ------------------------------------------------------------ Loading ----
  if (loading) {
    return (
      <div className="p-6 sm:p-10 max-w-7xl mx-auto">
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

  // -------------------------------------------------------- Onboarding ----
  if (needsOnboarding) {
    return (
      <div className="p-6 sm:p-10 max-w-2xl mx-auto">
        <div className="bg-bg-card border border-border-default rounded-3xl p-8 space-y-6 shadow-soft">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-brand-600" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-text-primary">Create Your Organization</h1>
              <p className="text-xs text-text-secondary">
                Your admin account is not linked to an organization yet. Set up your organization to initialize your dashboard and default branch.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCreateOrg} className="space-y-4">
            <div>
              <label className="block text-text-secondary mb-1 text-xs font-medium">Organization Name</label>
              <input
                type="text"
                name="orgName"
                required
                placeholder="Acme Corporation"
                className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 transition"
              />
            </div>
            <div>
              <label className="block text-text-secondary mb-1 text-xs font-medium">Organization Slug</label>
              <input
                type="text"
                name="orgSlug"
                required
                pattern="[a-z0-9-]+"
                placeholder="acme-corporation"
                className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 transition"
              />
            </div>
            <button
              type="submit"
              disabled={creatingOrg}
              className="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/25 transition disabled:opacity-50"
            >
              {creatingOrg ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Create Organization & Open Dashboard'}
            </button>
          </form>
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
    { title: 'Currently Waiting', value: summary.totalWaiting ?? 0, sub: `${summary.walkInCount ?? 0} walk-ins`, icon: Clock, tint: 'bg-amber-100 text-amber-600' },
    { title: 'Avg Wait Time', value: `${summary.avgWaitTimeMinutes ?? 0}m`, sub: `${summary.avgServiceTimeMinutes ?? 0}m service`, icon: TrendingUp, tint: 'bg-indigo-100 text-indigo-600' },
    { title: 'Active Counters', value: activeCounters, sub: `${counters.length} total desks`, icon: Monitor, tint: 'bg-emerald-100 text-emerald-600' },
  ];

  const maxHourly = Math.max(1, ...hourly.map((h) => h.count ?? h.total ?? 0));

  return (
    <div className="p-6 sm:p-10 max-w-7xl mx-auto space-y-8">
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
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/25 transition flex items-center gap-2"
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
          { to: '/admin/staff', label: 'Team & Staff', desc: 'Invite & assign operators', icon: Users, tint: 'bg-emerald-100 text-emerald-600' },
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
          <div className="flex items-end gap-1.5 h-32">
            {hourly.map((h, i) => {
              const val = h.count ?? h.total ?? 0;
              return (
                <div key={i} className="flex-1 flex flex-col items-center justify-end gap-1 group" title={`${h.hour ?? i}:00 — ${val}`}>
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-brand-500 to-indigo-400 opacity-80 group-hover:opacity-100 transition-opacity"
                    style={{ height: `${Math.max(4, (val / maxHourly) * 100)}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] text-text-muted mt-2">
            <span>{hourly[0]?.hour ?? 0}:00</span>
            <span>{hourly[hourly.length - 1]?.hour ?? 23}:00</span>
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
