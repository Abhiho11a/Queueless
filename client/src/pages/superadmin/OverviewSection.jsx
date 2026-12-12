import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { superAdminApi } from '../../api/superAdmin.api';
import {
  Building2,
  Activity,
  Rocket,
  Hourglass,
  Users,
  ShieldCheck,
  Mail,
  Clock,
  PauseCircle,
  Archive,
} from 'lucide-react';
import { StatCard, LoadingState, ErrorState, StatusBadge } from './SuperAdminUi';

const actionLabel = {
  ORGANIZATION_CREATED: 'Organization created',
  INVITATION_CREATED: 'Invitation created',
  INVITATION_RESENT: 'Invitation resent',
  INVITATION_REVOKED: 'Invitation revoked',
  INVITATION_ACCEPTED: 'Invitation accepted',
  MEMBERSHIP_CREATED: 'Membership created',
  ORGANIZATION_STATE_CHANGED: 'Organization state changed',
};

export default function OverviewSection({ orgCount: _orgCount, setOrgCount }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.overview();
      setData(res.data);
      if (setOrgCount && res.data.organizations) {
        setOrgCount(res.data.organizations.total);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [setOrgCount]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState rows={5} />;
  if (error || !data) return <ErrorState message={error} onRetry={load} />;

  const org = data.organizations;
  const stats = [
    { label: 'Total Organizations', value: org.total, icon: Building2, tint: 'text-text-secondary bg-bg-secondary/30' },
    { label: 'Active', value: org.active, icon: Activity, tint: 'text-emerald-700 bg-emerald-500/10' },
    { label: 'Onboarding', value: org.onboarding, icon: Rocket, tint: 'text-violet-600 bg-violet-500/10' },
    { label: 'Pending Owner Activation', value: org.pendingOwnerActivation, icon: Hourglass, tint: 'text-amber-500 bg-amber-500/10' },
    { label: 'Suspended', value: org.suspended, icon: PauseCircle, tint: 'text-rose-600 bg-rose-500/10' },
    { label: 'Archived', value: org.archived, icon: Archive, tint: 'text-text-secondary bg-bg-card/30' },
    { label: 'Platform Users', value: data.users.total, icon: Users, tint: 'text-pink-600 bg-pink-500/10' },
    { label: 'Active Memberships', value: data.memberships.active, icon: ShieldCheck, tint: 'text-teal-600 bg-teal-500/10' },
    { label: 'Pending Owner Invitations', value: data.invitations.pendingOwner, icon: Mail, tint: 'text-indigo-600 bg-indigo-500/10' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-bold text-text-primary">Overview</h2>
        <p className="text-xs text-text-secondary mt-0.5">
          Welcome back, {user?.name || user?.email}. Platform health at a glance.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>

      {/* Recent activity */}
      <div className="bg-bg-card border-border-default rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-border-default">
          <h3 className="font-bold text-text-primary flex items-center gap-2">
            <Clock className="w-4 h-4 text-text-secondary" /> Recent Platform Activity
          </h3>
        </div>
        {data.recentActivity.length === 0 ? (
          <div className="p-8 text-center text-sm text-text-secondary">No recent activity yet.</div>
        ) : (
          <ul className="divide-y divide-border-border-default/60">
            {data.recentActivity.map((a) => (
              <li key={String(a._id)} className="flex items-center gap-4 px-5 py-3.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-secondary truncate">
                    {actionLabel[a.action] || a.action}
                  </p>
                  <p className="text-[11px] text-text-secondary truncate">
                    {a.organization ? a.organization.name : 'Platform'} {a.actor ? `· ${a.actor.name || a.actor.email}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={a.action === 'ORGANIZATION_CREATED' ? 'ACTIVE' : undefined} />
                  <span className="text-[11px] text-text-secondary whitespace-nowrap">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}