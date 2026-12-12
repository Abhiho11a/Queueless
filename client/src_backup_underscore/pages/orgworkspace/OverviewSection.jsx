import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import {
  Building2,
  Layers,
  Monitor,
  Users,
  CalendarCheck,
  CheckCircle2,
  Mail,
} from 'lucide-react';
import { StatCard, StatusBadge, LoadingState, ErrorState, EmptyState } from './OrgWorkspaceUi';

export default function OverviewSection({ org }) {
  const [branches, setBranches] = useState(null);
  const [services, setServices] = useState(null);
  const [counters, setCounters] = useState(null);
  const [invitations, setInvitations] = useState(null);
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const orgId = org?._id;
      const [branchRes, serviceRes, counterRes, invRes, memberRes] = await Promise.all([
        orgId ? orgWorkspaceApi.listBranches(orgId) : Promise.resolve(null),
        orgWorkspaceApi.getServices(),
        orgWorkspaceApi.getCounters(),
        orgWorkspaceApi.listInvitations(),
        orgWorkspaceApi.listMembers(),
      ]);
      setError(null);
      setBranches(branchRes?.data || []);
      setServices(serviceRes?.data || []);
      setCounters(counterRes?.data || []);
      setInvitations(invRes?.data?.invitations || invRes?.data || []);
      setMembers(memberRes?.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load overview.');
    }
  }, [org]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;

  const activeServices = (services || []).filter((s) => s.status === 'ACTIVE');
  const activeCounters = (counters || []).filter((c) => c.status === 'ACTIVE');
  const pendingInvites = (invitations || []).filter((i) => i.status === 'PENDING');
  const activeMembers = (members || []).filter((m) => m.status === 'ACTIVE');
  const totalBranches = (branches || []).filter((b) => b.status === 'ACTIVE').length;

  return (
    <div className="space-y-8">
      {/* Lifecycle banner */}
      {org?.status && (
        <div className="flex items-center justify-between bg-bg-card/60 border border-border-default rounded-2xl px-5 py-4">
          <div className="flex items-center gap-3">
            <Building2 className="w-5 h-5 text-accent-primary" />
            <div>
              <p className="text-sm font-bold text-text-primary">{org?.name}</p>
              <p className="text-[11px] text-text-muted">{org?.industryType || 'OTHER'}</p>
            </div>
          </div>
          <StatusBadge status={org.status} />
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active Branches" value={totalBranches} icon={Building2} tint="bg-accent-primary/10 text-accent-primary/80" />
        <StatCard label="Active Services" value={activeServices.length} icon={Layers} tint="bg-accent-primary/10 text-accent-primary/80" />
        <StatCard label="Active Counters" value={activeCounters.length} icon={Monitor} tint="bg-teal-500/10 text-teal-600" />
        <StatCard label="Active Members" value={activeMembers.length} icon={Users} tint="bg-status-success/10 text-status-success" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Pending Team Invitations" value={pendingInvites.length} icon={Mail} tint="bg-warning/10 text-warning/80" />
        <StatCard label="Platform Status" value={org?.status === 'ACTIVE' ? 'Live' : org?.status || '—'} icon={CheckCircle2} tint="bg-status-success/10 text-status-success" />
        <StatCard label="Today" value={new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} icon={CalendarCheck} tint="bg-indigo-500/10 text-indigo-600" />
      </div>

      {/* Branches summary */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
            <Building2 className="w-4 h-4 text-accent-primary" /> Branches
          </h2>
        </div>
        {branches === null ? (
          <LoadingState rows={2} />
        ) : branches.length === 0 ? (
          <EmptyState message="No branches configured yet." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {branches.map((b) => (
              <div key={b._id} className="bg-bg-card/60 border border-border-default rounded-2xl p-5 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-text-primary">{b.name}</p>
                  <p className="text-xs text-text-muted font-mono uppercase">Code · {b.code}</p>
                </div>
                <StatusBadge status={b.status} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending invitations */}
      <section>
        <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
          <Mail className="w-4 h-4 text-warning" /> Pending Invitations
        </h2>
        {invitations === null ? (
          <LoadingState rows={2} />
        ) : pendingInvites.length === 0 ? (
          <EmptyState message="No pending invitations." />
        ) : (
          <div className="bg-bg-card/60 border border-border-default rounded-2xl divide-y divide-border-border-default">
            {pendingInvites.map((inv) => (
              <div key={inv._id} className="px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-text-primary">{inv.email}</p>
                  <p className="text-xs text-text-muted">{inv.intendedRole}</p>
                </div>
                <StatusBadge status={inv.status} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}