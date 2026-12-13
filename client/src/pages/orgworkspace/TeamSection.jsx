import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { assignmentApi } from '../../api/assignment.api';
import { Users, Mail, GitBranch, Plus, Loader2, RotateCcw, Ban } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState } from './OrgWorkspaceUi';

const TABS = [
  { key: 'members', label: 'Members', icon: Users },
  { key: 'invitations', label: 'Invitations', icon: Mail },
  { key: 'assignments', label: 'Branch Assignments', icon: GitBranch },
];

export default function TeamSection({ role }) {
  const [tab, setTab] = useState('members');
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
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition ${
                active ? 'text-accent-primary border-accent-primary' : 'text-text-muted hover:text-text-primary border-transparent'}
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'members' && <MembersTab />}
      {tab === 'invitations' && <InvitationsTab role={role} />}
      {tab === 'assignments' && <AssignmentsTab />}
    </div>
  );
}

function MembersTab() {
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.listMembers();
      const data = res?.data || [];
      setError(null);
      setMembers(Array.isArray(data) ? data : data.members || []);
    } catch (err) {
      setError(err?.message || 'Failed to load members.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <h2 className="text-base font-bold text-text-primary mb-4">Organization Members</h2>
      {error && <ErrorState message={error} onRetry={load} />}
      {members === null ? (
        <LoadingState rows={4} />
      ) : members.length === 0 ? (
        <EmptyState message="No members yet." />
      ) : (
        <div className="bg-bg-card border border-border-default rounded-2xl divide-y divide-border-border-default">
          {members.map((m) => (
            <div key={m._id} className="px-5 py-4 flex items-center justify-between">
              <div>
                <p className="font-semibold text-text-primary">{m.name || m.userId?.name || 'Member'}</p>
                <p className="text-xs text-text-muted">{m.email || m.userId?.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={m.role} />
                <StatusBadge status={m.status} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function InvitationsTab({ role }) {
  const [invitations, setInvitations] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ email: '', intendedRole: 'STAFF', managerScope: 'SELECTED_BRANCHES', branchIds: [] });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.listInvitations();
      const data = res?.data?.invitations || res?.data || [];
      setError(null);
      setInvitations(data);
    } catch (err) {
      setError(err?.message || 'Failed to load invitations.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e) => {
    e.preventDefault();
    if (!form.email || !form.intendedRole) return;
    try {
      setSaving(true);
      setMessage(null);
      setError(null);
      await orgWorkspaceApi.createInvitation({
        email: form.email,
        intendedRole: form.intendedRole,
        managerScope: form.intendedRole === 'ORGANIZATION_MANAGER' ? form.managerScope : undefined,
        branchIds: form.branchIds,
      });
      setForm({ email: '', intendedRole: 'STAFF', managerScope: 'SELECTED_BRANCHES', branchIds: [] });
      setShowForm(false);
      setMessage('Invitation created.');
      load();
    } catch (err) {
      setError(err?.message || 'Failed to create invitation.');
    } finally {
      setSaving(false);
    }
  };

  const resend = async (id) => {
    try {
      setBusyId(id);
      setError(null);
      await orgWorkspaceApi.resendInvitation(id);
      setMessage('Invitation resent; previous token invalidated.');
      load();
    } catch (err) {
      setError(err?.message || 'Failed to resend.');
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (id) => {
    if (!window.confirm('Revoke this invitation? It can no longer be accepted.')) return;
    try {
      setBusyId(id);
      setError(null);
      await orgWorkspaceApi.revokeInvitation(id);
      setMessage('Invitation revoked.');
      load();
    } catch (err) {
      setError(err?.message || 'Failed to revoke.');
    } finally {
      setBusyId(null);
    }
  };

  const canInvite = ['ORGANIZATION_OWNER', 'ORGANIZATION_MANAGER'].includes(role);

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-bold text-text-primary">Invitations</h2>
        {canInvite && (
          <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition">
            <Plus className="w-3.5 h-3.5" /> Invite
          </button>
        )}
      </div>

      {message && <p className="text-xs text-status-success mb-3">{message}</p>}
      {error && <p className="text-xs text-danger mb-3">{error}</p>}

      {showForm && canInvite && (
        <form onSubmit={create} className="bg-bg-card/60 border border-border-default rounded-2xl p-5 mb-5 space-y-4 text-xs max-w-lg">
          <input type="email" placeholder="Email address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50" required />
          <div>
            <label className="block text-text-muted mb-1">Intended role</label>
            <select value={form.intendedRole} onChange={(e) => setForm({ ...form, intendedRole: e.target.value })} className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50">
              <option value="ORGANIZATION_MANAGER">Organization Manager</option>
              <option value="BRANCH_MANAGER">Branch Manager</option>
              <option value="STAFF">Staff</option>
            </select>
          </div>
          {form.intendedRole === 'ORGANIZATION_MANAGER' && (
            <div>
              <label className="block text-text-muted mb-1">Manager scope</label>
              <select value={form.managerScope} onChange={(e) => setForm({ ...form, managerScope: e.target.value })} className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50">
                <option value="ORG_WIDE">Org-wide</option>
                <option value="SELECTED_BRANCHES">Selected branches</option>
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl bg-bg-card text-text-primary text-xs font-semibold border border-border-default">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-accent-primary text-white text-xs font-semibold flex items-center gap-1.5 transition">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Send invite
            </button>
          </div>
        </form>
      )}

      {invitations === null ? (
        <LoadingState rows={4} />
      ) : invitations.length === 0 ? (
        <EmptyState message="No invitations." />
      ) : (
        <div className="bg-bg-card/60 border border-border-default rounded-2xl divide-y divide-border-border-default">
          {invitations.map((inv) => (
            <div key={inv._id} className="px-5 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-text-primary">{inv.email}</p>
                  <p className="text-xs text-text-muted">{inv.intendedRole}</p>
                </div>
                <StatusBadge status={inv.status} />
              </div>
              {inv.status === 'PENDING' && (
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={() => resend(inv._id)}
                    disabled={busyId === inv._id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-card/50 hover:bg-bg-card/80 text-text-primary text-xs font-semibold border border-border-default/30 disabled:opacity-40 transition"
                  >
                    {busyId === inv._id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />} Resend
                  </button>
                  <button
                    onClick={() => revoke(inv._id)}
                    disabled={busyId === inv._id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-card/50 hover:bg-bg-card/80 text-danger text-xs font-semibold border border-danger/30 disabled:opacity-40 transition"
                  >
                    <Ban className="w-3 h-3" /> Revoke
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AssignmentsTab() {
  const [assignments, setAssignments] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await assignmentApi.list();
      const data = res?.data || [];
      setError(null);
      setAssignments(Array.isArray(data) ? data : data.assignments || []);
    } catch (err) {
      setError(err?.message || 'Failed to load staff assignments.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (assignment) => {
    const next = assignment.status === 'ACTIVE' ? 'deactivate' : 'reactivate';
    try {
      setBusyId(assignment._id);
      setError(null);
      setMessage(null);
      await assignmentApi[next](assignment._id);
      setMessage(`Staff assignment ${next === 'deactivate' ? 'deactivated' : 'reactivated'}.`);
      await load();
    } catch (err) {
      setError(err?.message || 'Failed to update staff assignment.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section>
      <h2 className="text-base font-bold text-text-primary mb-1">Staff assignments</h2>
      <p className="text-xs text-text-muted mb-4">
        Assignment management is enforced server-side. Each staff member is limited to the branches and counters listed here.
      </p>
      {message && <p className="text-xs text-status-success mb-3">{message}</p>}
      {error && <ErrorState message={error} onRetry={load} />}
      {assignments === null ? (
        <LoadingState rows={4} />
      ) : assignments.length === 0 ? (
        <EmptyState message="No staff assignments." />
      ) : (
        <div className="bg-bg-card/60 border border-border-default rounded-2xl divide-y divide-border-border-default">
          {assignments.map((a) => {
            const active = a.status === 'ACTIVE';
            return (
              <div key={a._id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-text-primary">
                    {a.branchId?.name || 'Branch'}{a.branchId?.code ? ` (${a.branchId.code})` : ''}
                  </p>
                  <p className="text-xs text-text-muted">
                    {a.membershipId?.role || 'STAFF'} · {a.counterIds?.length || 0} counter(s)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                    {a.status}
                  </span>
                  <button
                    onClick={() => toggle(a)}
                    disabled={busyId === a._id}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition disabled:opacity-40 ${active ? 'text-danger border-danger/30 hover:bg-danger/5' : 'text-status-success border-status-success/30 hover:bg-status-success/5'}`}
                  >
                    {busyId === a._id ? <Loader2 className="w-3 h-3 animate-spin" /> : active ? <Ban className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                    {active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}