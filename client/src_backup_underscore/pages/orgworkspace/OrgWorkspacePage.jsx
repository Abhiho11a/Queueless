import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import { Building2, LogOut, ShieldCheck } from 'lucide-react';
import { LoadingState, ErrorState } from './OrgWorkspaceUi';
import OrganizationAdminLayout from '../../components/layout/OrganizationAdminLayout';

export default function OrgWorkspacePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [memberships, setMemberships] = useState(null);
  const [activeMembership, setActiveMembership] = useState(null);
  const [error, setError] = useState(null);
  const [selecting, setSelecting] = useState(false);

  const resolveWorkspace = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.getMemberships();
      setError(null);
      const list = res?.data?.memberships || [];
      setMemberships(list);

      const active = list.filter((m) => m.active);
      if (active.length === 0) {
        setActiveMembership(null);
        return;
      }
      if (active.length === 1) {
        const m = active[0];
        // Re-select to obtain a fresh signed workspace token.
        const ws = await orgWorkspaceApi.selectWorkspace(m._id);
        const token = ws?.data?.workspaceToken;
        if (token) {
          localStorage.setItem('queueless_workspace', token);
          localStorage.setItem('queueless_workspace_membership_id', m._id);
        }
        setActiveMembership(m);
        return;
      }
      // Multiple active memberships -> require explicit selection.
      setActiveMembership({ multi: true, active });
    } catch (err) {
      setError(err?.message || 'Failed to resolve your workspace.');
    }
  }, []);

  useEffect(() => {
    resolveWorkspace();
  }, [resolveWorkspace]);

  const handleSelect = async (membershipId) => {
    try {
      setSelecting(true);
      setError(null);
      const ws = await orgWorkspaceApi.selectWorkspace(membershipId);
      const token = ws?.data?.workspaceToken;
      if (token) {
        localStorage.setItem('queueless_workspace', token);
        localStorage.setItem('queueless_workspace_membership_id', membershipId);
      }
      const m = memberships.find((x) => x._id === membershipId);
      setActiveMembership(m);
    } catch (err) {
      setError(err?.message || 'Could not select that workspace.');
    } finally {
      setSelecting(false);
    }
  };

  const handleLogout = () => {
    orgWorkspaceApi.clearWorkspace();
    logout();
    navigate('/login');
  };

  const org = activeMembership?.organization || null;
  const role = activeMembership?.role || null;

  // Loading
  if (memberships === null && !error) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary">
        <WorkspaceHeader user={user} onLogout={handleLogout} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <LoadingState rows={4} />
        </main>
      </div>
    );
  }

  // No active membership -> denied
  if (activeMembership === null && !error) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary">
        <WorkspaceHeader user={user} onLogout={handleLogout} />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="bg-bg-card/60 border border-border-default rounded-2xl p-8 text-center">
            <ShieldCheck className="w-10 h-10 text-status-success mx-auto mb-3" />
            <h2 className="text-lg font-bold text-text-primary">No active organization workspace</h2>
            <p className="text-text-muted mt-2 max-w-md mx-auto">
              You do not have an active organization membership. Owner/Manager access
              requires an active membership for a non-suspended organization.
            </p>
            <button
              onClick={handleLogout}
              className="mt-5 px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition"
            >
              Sign out
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Workspace selection flow (multiple active memberships)
  if (activeMembership?.multi) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary">
        <WorkspaceHeader user={user} onLogout={handleLogout} />
        <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <h2 className="text-xl font-bold text-text-primary mb-1">Choose an organization workspace</h2>
          <p className="text-text-muted mb-6">You belong to multiple organizations. Select one to continue.</p>
          {error && <ErrorState message={error} />}
          <div className="space-y-3">
            {activeMembership.active.map((m) => (
              <button
                key={m._id}
                disabled={selecting}
                onClick={() => handleSelect(m._id)}
                className="w-full flex items-center justify-between p-5 rounded-2xl bg-bg-card/60 border border-border-default hover:border-accent-primary/40 transition text-left"
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent-primary via-accent-secondary to-text-text-secondary/20 flex items-center justify-center">
                    <Building2 className="w-5 h-5 text-text-secondary" />
                  </div>
                  <div>
                    <p className="font-bold text-text-primary">{m.organization?.name || 'Organization'}</p>
                    <p className="text-xs text-text-muted">{m.role}</p>
                  </div>
                </div>
                <span className="text-xs text-accent-primary/80 font-semibold">Select →</span>
              </button>
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <OrganizationAdminLayout org={org} role={role} onLogout={handleLogout}>
      <Outlet context={{ org, role }} />
    </OrganizationAdminLayout>
  );
}

function WorkspaceHeader({ user, org, role, onLogout }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border-default/80 bg-bg-card/80 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-accent-primary via-accent-secondary to-text-text-secondary/20 flex items-center justify-center">
            <Building2 className="w-5 h-5 text-text-secondary" />
          </div>
          <div>
            <h1 className="font-bold text-text-primary text-base leading-tight">
              {org?.name || 'Organization Workspace'}
            </h1>
            <p className="text-[11px] text-text-muted leading-tight">
              {role ? `${role} · QueueLess` : 'QueueLess'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:block text-right">
            <p className="text-xs font-semibold text-text-muted">{user?.name}</p>
            <p className="text-[11px] text-text-muted">{user?.email}</p>
          </div>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-medium border border-border-default transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </div>
    </header>
  );
}