import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import { useAuth } from '../../context/AuthContext';
import { Users, Search, ChevronDown, ChevronUp, Trash2, Loader2 } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';

const PLATFORM_ROLES = ['ALL', 'SUPER_ADMIN', 'USER'];
const USER_STATUSES = ['ALL', 'ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_SETUP'];

function UserRow({ user, currentUserId, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isSelf = String(user._id) === String(currentUserId);
  const isSuperAdmin = (user.platformRole || user.role) === 'SUPER_ADMIN';
  const hasExistingOrganization = Boolean(user.hasExistingOrganization);
  const canDelete = !isSelf && !isSuperAdmin && !hasExistingOrganization;

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && !detail) {
      setLoadingDetail(true);
      try {
        const res = await superAdminApi.getUser(user._id);
        setDetail(res.data.user);
      } catch {
        setDetail(null);
      } finally {
        setLoadingDetail(false);
      }
    }
  };

  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    const label = user.name || user.email || 'this user';
    if (!window.confirm(`Delete user "${label}"? This will remove their account and memberships. This cannot be undone.`)) return;
    try {
      setDeleting(true);
      await superAdminApi.deleteUser(user._id);
      onDeleted?.();
    } catch (e) {
      alert(e?.message || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="border-b border-border-default/60 last:border-0">
      <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-bg-secondary/30 transition">
        <div className="w-9 h-9 rounded-xl bg-bg-card border border-border-default flex items-center justify-center flex-shrink-0">
          <Users className="w-4 h-4 text-text-secondary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-text-primary font-medium truncate">
            {user.name}
            {isSelf && <span className="ml-2 text-[10px] font-semibold text-brand-700">(You)</span>}
          </p>
          <p className="text-[11px] text-text-secondary truncate">{user.email}</p>
        </div>
        <div className="hidden sm:block text-sm text-text-secondary">{user.membershipCount ?? 0} memberships</div>
        <div className="text-right"><StatusBadge status={user.platformRole || user.role} /></div>
        <button
          onClick={handleDelete}
          disabled={!canDelete || deleting}
          className={`p-2 rounded-lg transition ${canDelete ? 'hover:bg-danger/10 text-danger' : 'text-text-muted/40 cursor-not-allowed'}`}
          title={
            isSelf
              ? 'You cannot delete your own account'
              : isSuperAdmin
                ? 'Super admin accounts cannot be deleted'
                : hasExistingOrganization
                  ? 'Delete is allowed only after this organization is deleted'
                  : 'Delete user'
          }
        >
          {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        </button>
        <button onClick={toggle} className="p-2 rounded-lg hover:bg-bg-secondary text-text-secondary transition" title={open ? 'Hide details' : 'View details'}>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>
      {open && (
        <div className="px-5 pb-4">
          <div className="rounded-xl bg-bg-card/40 border-border-default p-4">
            {loadingDetail ? (
              <p className="text-xs text-text-secondary">Loading memberships…</p>
            ) : detail?.memberships?.length ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Memberships</p>
                {detail.memberships.map((m) => (
                  <div key={String(m._id)} className="flex items-center gap-3 text-xs">
                    <span className="text-text-secondary">{m.organization?.name || 'Organization'}</span>
                    <StatusBadge status={m.role} />
                    <StatusBadge status={m.status} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-text-secondary">No organizational memberships.</p>
            )}
            <div className="flex items-center gap-4 mt-3 text-[11px] text-text-secondary">
              <span>Account status: <StatusBadge status={detail?.status || user.status} /></span>
              <span>Joined {new Date(detail?.createdAt || user.createdAt).toLocaleDateString()}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlatformUsersSection() {
  const { user: currentUser } = useAuth();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [platformRole, setPlatformRole] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listUsers({ search, platformRole, status, page, limit: 10 });
      setItems(res.data.items || []);
      setPagination(res.data.pagination);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, platformRole, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-text-primary">Platform Users</h2>
        <p className="text-xs text-text-secondary mt-0.5">Accounts registered on the platform</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by name or email…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50"
          />
        </div>
        <select
          value={platformRole}
          onChange={(e) => { setPlatformRole(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm focus:outline-none focus:ring-2 focus:border-brand-500/50"
        >
          {PLATFORM_ROLES.map((r) => (
            <option key={r} value={r}>{r === 'ALL' ? 'All platform roles' : r}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm focus:outline-none focus:ring-2 focus:border-brand-500/50"
        >
          {USER_STATUSES.map((s) => (
            <option key={s} value={s}>{s === 'ALL' ? 'All account statuses' : s}</option>
          ))}
        </select>
      </div>

      <div className="bg-bg-card border-border-default rounded-2xl overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState message={search || platformRole !== 'ALL' || status !== 'ALL' ? 'No users match your filters.' : 'No users registered yet.'} />
        ) : (
          <>
            {items.map((u) => (
              <UserRow key={String(u._id)} user={u} currentUserId={currentUser?.id || currentUser?._id} onDeleted={load} />
            ))}
            <Pagination pagination={pagination} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}