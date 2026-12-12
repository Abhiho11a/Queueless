import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import { ScrollText, Search } from 'lucide-react';
import { LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';

const ACTION_OPTIONS = [
  'ALL',
  'ORGANIZATION_CREATED',
  'INVITATION_CREATED',
  'INVITATION_RESENT',
  'INVITATION_REVOKED',
  'MEMBERSHIP_CREATED',
  'ORGANIZATION_STATE_CHANGED',
];

const actionLabel = {
  ORGANIZATION_CREATED: 'Organization created',
  INVITATION_CREATED: 'Invitation created',
  INVITATION_RESENT: 'Invitation resent',
  INVITATION_REVOKED: 'Invitation revoked',
  MEMBERSHIP_CREATED: 'Membership created',
  ORGANIZATION_STATE_CHANGED: 'Organization state changed',
};

export default function AuditLogsSection() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [action, setAction] = useState('ALL');
  const [orgSearch, setOrgSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  // Debounce org/date filters via a small effect delay.
  const [debounced, setDebounced] = useState({ orgSearch: '', from: '', to: '' });
  useEffect(() => {
    const t = setTimeout(() => setDebounced({ orgSearch, from, to }), 350);
    return () => clearTimeout(t);
  }, [orgSearch, from, to]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { action, page, limit: 15 };
      if (debounced.from) params.from = debounced.from;
      if (debounced.to) params.to = debounced.to;
      // Organization filter is applied client-side over the returned page for
      // simplicity; the endpoint's organization filter expects an ObjectId.
      const res = await superAdminApi.listAudits(params);
      let list = res.data.items || [];
      if (debounced.orgSearch.trim()) {
        const q = debounced.orgSearch.trim().toLowerCase();
        list = list.filter((a) => (a.organization?.name || '').toLowerCase().includes(q));
      }
      setItems(list);
      setPagination(res.data.pagination);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [action, debounced, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-text-primary">Audit Logs</h2>
        <p className="text-xs text-text-secondary mt-0.5">Append-only activity records · read-only</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-3">
        <select
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm focus:outline-none focus:ring-2 focus:border-brand-500/50"
        >
          {ACTION_OPTIONS.map((a) => (
            <option key={a} value={a}>{a === 'ALL' ? 'All actions' : actionLabel[a]}</option>
          ))}
        </select>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
          <input
            value={orgSearch}
            onChange={(e) => { setOrgSearch(e.target.value); setPage(1); }}
            placeholder="Filter by organization name…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50"
          />
        </div>
        <input
          type="date"
          value={from}
          onChange={(e) => { setFrom(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm focus:outline-none focus:ring-2 focus:border-brand-500/50"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => { setTo(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm focus:outline-none focus:ring-2 focus:border-brand-500/50"
        />
      </div>

      <div className="bg-bg-card border-border-default rounded-2xl overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState message="No audit records match your filters." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-text-secondary border-b border-border-default">
                    <th className="px-5 py-3 font-semibold">Action</th>
                    <th className="px-5 py-3 font-semibold">Actor</th>
                    <th className="px-5 py-3 font-semibold">Organization</th>
                    <th className="px-5 py-3 font-semibold">Resource</th>
                    <th className="px-5 py-3 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((a) => (
                    <tr key={String(a._id)} className="border-b border-border-default/60 last:border-0 hover:bg-bg-secondary/30 transition">
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-2 text-text-secondary">
                          <ScrollText className="w-4 h-4 text-text-secondary" />
                          {actionLabel[a.action] || a.action}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-text-secondary">{a.actor?.name || a.actor?.email || '—'}</td>
                      <td className="px-5 py-3.5 text-text-secondary">{a.organization?.name || 'Platform'}</td>
                      <td className="px-5 py-3.5 text-xs text-text-secondary">{a.resourceType} · {String(a.resourceId || '').slice(0, 12)}</td>
                      <td className="px-5 py-3.5 text-xs text-text-secondary whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}