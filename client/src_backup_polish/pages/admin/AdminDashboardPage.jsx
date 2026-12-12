import React, { useState, useEffect, useCallback } from 'react';
import { organizationApi } from '../../api/organization.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import { Building2, Loader2, CheckCircle2, AlertCircle, Briefcase } from 'lucide-react';

export default function AdminDashboardPage() {
  const [needsOnboarding, setNeedsOnboarding] = useState(true);
  const [org, setOrg] = useState(null);
  const [counters, setCounters] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState(null);
  const [creatingOrg, setCreatingOrg] = useState(false);

  const fetchOrg = useCallback(async () => {
    try {
      setError(null);
      const res = await organizationApi.getMyOrg();
      setOrg(res.data.organization);
      setNeedsOnboarding(false);
    } catch (err) {
      setError(err.message || 'Failed to load organization');
      setNeedsOnboarding(true);
    }
  });

  useEffect(() => {
    fetchOrg();
  }, [fetchOrg]);

  if (needsOnboarding) {
    return (
      <div className="p-6 sm:p-10 max-w-2xl mx-auto">
        <div className="bg-bg-card/50 border-border-default rounded-3xl p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-brand-600/15 border-border-default flex items-center justify-center">
              <Building2 className="w-5 h-5 text-brand-400" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-text-primary">Create Your Organization</h1>
              <p className="text-xs text-text-secondary">
                Your admin account is not linked to an organization yet. Set up your organization to initialize your dashboard and default branch.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={async (e) => {
            e.preventDefault();
            try {
              setCreatingOrg(true);
              setError(null);
              await organizationApi.createOrg({
                name: e.target.orgName.value,
                slug: e.target.orgSlug.value,
              });
              setCreatingOrg(false);
              setNeedsOnboarding(false);
            } catch (err) {
              setError(err.message || 'Failed to create organization');
              setCreatingOrg(false);
            }
          }}>
            <div className="space-y-4">
              <div>
                <label className="block text-text-secondary mb-1">Organization Name</label>
                <input
                  type="text"
                  name="orgName"
                  required
                  className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus-border-brand-500/50"
                />
              </div>
              <div>
                <label className="block text-text-secondary mb-1">Organization Slug</label>
                <input
                  type="text"
                  name="orgSlug"
                  required
                  pattern="[a-z0-9-]+"
                  className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus-border-brand-500/50"
                />
              </div>
              <button
                type="submit"
                disabled={creatingOrg}
                className="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-text-primary font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/30 transition"
              >
                {creatingOrg ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Create Organization & Open Dashboard'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // KPI Stats component
  const KpiStat = ({ title, count, trend, completion, icon, iconColor }) => (
    <div className="bg-bg-card/50 border-border-default rounded-3xl p-5 backdrop-blur">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-text-secondary">{title}</span>
        <icon className={`w-5 h-5 ${iconColor}`} />
      </div>
      <div className="text-2xl sm:text-3xl font-extrabold text-text-primary">{count}</div>
      <span className="text-[11px] text-brand-400 font-medium mt-1 inline-block">
        {trend} served &bull; {completion}% completed
      </span>
    </div>
  );

  const activeCounters = counters.filter((c) => c.status === 'ACTIVE').length;
  const summary = analytics?.summary || {
    totalIssued: 0,
    totalServed: 0,
    totalWaiting: 0,
    avgWaitTimeMinutes: 0,
    avgServiceTimeMinutes: 0,
    completionRate: 0,
  };
  const hourlyData = analytics?.hourlyDistribution || [];
  const servicesData = analytics?.servicesBreakdown || [];

  return (
    <div className="p-6 sm:p-10 max-w-7xl mx-auto space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border-default">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary">
              {org?.name || 'Executive Dashboard'}
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 border border-brand-500/20">
              {org?.industryType || 'ENTERPRISE'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary">
            Real-time queue operations, customer velocity, and facility telemetry.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/admin/qr"
            className="px-3.5 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-bold border border-border-default hover:border-border-soft transition flex items-center gap-2"
          >
            <QrCode className="w-4 h-4" /> QR Desk
          </Link>
          <Link
            to="/staff/dashboard"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-text-primary text-xs font-bold shadow-lg shadow-emerald-600/30 transition flex items-center gap-2"
          >
            <Monitor className="w-4 h-4" /> Staff Console
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
        <KpiStat
          title="Today's Volume"
          count={summary.totalIssued}
          trend={summary.totalServed}
          completion={summary.completionRate}
          icon={Users}
          iconColor="text-brand-400"
        />
        <KpiStat
          title="Currently Waiting"
          count={summary.totalWaiting}
          trend={summary.totalServed}
          completion={summary.completionRate}
          icon={Clock}
          iconColor="text-amber-400"
        />
        <KpiStat
          title="Avg Wait Time"
          count={summary.avgWaitTimeMinutes}
          trend={summary.avgServiceTimeMinutes}
          completion={summary.completionRate}
          icon={TrendingUp}
          iconColor="text-brand-400"
        />
        <KpiStat
          title="Active Counters"
          count={activeCounters}
          trend={counters.length}
          completion={counters.length > 0 ? '100%' : '0%'}
          icon={Monitor}
          iconColor="text-emerald-400"
        />
      </div>

      {/* Counters Section */}
      <div className="mt-8">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary">
          {org?.name || 'Executive Dashboard'}
        </h2>
        <p className="text-xs sm:text-sm text-text-secondary">
          Operational counter desks and performance metrics.
        </p>
      </div>
    </div>
  );
}