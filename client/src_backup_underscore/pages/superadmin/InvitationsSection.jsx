import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import { Mail, Search, RotateCw, Ban, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';

const INV_STATUSES = ['ALL', 'PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'];

function InvitationRow({ inv, onResend, onRevoke, busy }) {
  const [open, setOpen] = useState(false);
  const isPending = inv.status === 'PENDING';

  return (
    <div className="border-b border-border-default/60 last:border-0">
      <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-bg-secondary/30 transition">
        <div className="w-9 h-9 rounded-xl bg-bg-card border-border-default flex items-center justify-center flex-shrink-0">
          <Mail className="w-4 h-4 text-amber-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-text-secondary font-medium truncate">{inv.email}</p>
          <p className="text-text-muted">
            {inv.organization?.name || 'Organization'} · {inv.intendedRole}
          </p>
        </div>
        <div className="hidden sm:block text-right">
          <StatusBadge status={inv.status} />
        </div>
        <div className="flex items-center gap-2">
          {isPending && (
            <>
              <button
                onClick={() => onResend(inv)}
                disabled={busy}
                title="Resend"
                className="p-2 rounded-lg hover:bg-bg-secondary text-text-secondary transition disabled:opacity-40"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                onClick={() => onRevoke(inv)}
                disabled={busy}
                title="Revoke"
                className="p-2 rounded-lg hover:bg-rose-500/20 text-rose-600 transition disabled:opacity-40"
              >
                <Ban className="w-4 h-4" />
              </button>
            </>
          )}
          <button onClick={() => setOpen(!open)} className="p-2 rounded-lg hover:bg-bg-secondary text-text-secondary transition">
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="px-5 pb-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <p className="text-slate-500">Created</p>
            <p className="text-slate-600 mt-0.5">{new Date(inv.createdAt).toLocaleString()}</p>
          </div>
          <div>
            <p className="text-slate-500">Expires</p>
            <p className="text-slate-600 mt-0.5">{inv.expiresAt ? new Date(inv.expiresAt).toLocaleString() : '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Invited by</p>
            <p className="text-slate-600 mt-0.5">{inv.invitedBy?.name || inv.invitedBy?.email || '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Scope</p>
            <p className="text-slate-600 mt-0.5">
              {inv.managerScope || (inv.branchIds?.length ? `${inv.branchIds.length} branch(es)` : 'Organization-wide')}
            </p>
          </div>
          {inv.acceptedAt && (
            <div>
              <p className="text-slate-500">Accepted</p>
              <p className="text-slate-600 mt-0.5">{new Date(inv.acceptedAt).toLocaleString()}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function InvitationsSection() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listInvitations({ search, status, page, limit: 10 });
      setItems(res.data.items || []);
      setPagination(res.data.pagination);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const resend = async (inv) => {
    setBusy(true);
    try {
      const res = await superAdminApi.resendInvitation(inv._id);
      setToast({ kind: 'success', text: 'Invitation resent.' });
      // Show dev preview only when backend reports a development-only delivery.
      if (res.data.delivery?.status === 'PREVIEW_ONLY' && res.data.delivery?.previewUrl) {
        setToast({ kind: 'dev', text: `Dev preview: ${res.data.delivery.previewUrl}` });
      }
      load();
    } catch (e) {
      setToast({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (inv) => {
    if (!window.confirm(`Revoke invitation for ${inv.email}?`)) return;
    setBusy(true);
    try {
      await superAdminApi.revokeInvitation(inv._id);
      setToast({ kind: 'success', text: 'Invitation revoked.' });
      load();
    } catch (e) {
      setToast({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`rounded-xl border p-3.5 text-sm ${
            toast.kind === 'error'
              ? 'bg-rose-500/10 border-rose-500/20 text-rose-600'
              : toast.kind === 'dev'
              ? 'bg-amber-500/10 border-amber-500/20 text-amber-600 text-[11px] break-all'
              : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div>
        <h2 className="text-lg font-bold text-text-primary">Invitations</h2>
        <p className="text-xs text-slate-500 mt-0.5">All organization invitations across the platform</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by invited email…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
          />
        </div>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
        >
          {INV_STATUSES.map((s) => (
            <option key={s} value={s}>{s === 'ALL' ? 'All statuses' : s}</option>
          ))}
        </select>
      </div>

      <div className="bg-bg-card/60 border border-border-default rounded-2xl overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState message={search || status !== 'ALL' ? 'No invitations match your filters.' : 'No invitations have been issued yet.'} />
        ) : (
          <>
            <div className="px-5 py-3 border-b border-border-default flex items-center gap-2 text-xs text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Raw tokens are never shown in this workspace.
            </div>
            {items.map((inv) => (
              <InvitationRow key={String(inv._id)} inv={inv} onResend={resend} onRevoke={revoke} busy={busy} />
            ))}
            <Pagination pagination={pagination} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
