import React, { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Ticket, Loader2, CheckCircle2, XCircle, Clock, Building2, Users, RefreshCw, AlertCircle } from 'lucide-react';
import { queueApi } from '../../api/queue.api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';

const STATUS_META = {
  WAITING: { label: 'Waiting in Virtual Queue', tone: 'text-amber-700 bg-amber-50 border-amber-200' },
  CALLED: { label: 'Proceed to Counter Now!', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  IN_SERVICE: { label: 'Currently Being Served', tone: 'text-brand-700 bg-brand-50 border-brand-200' },
  COMPLETED: { label: 'Service Complete', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  SKIPPED: { label: 'Skipped', tone: 'text-rose-700 bg-rose-50 border-rose-200' },
  NO_SHOW: { label: 'No show', tone: 'text-rose-700 bg-rose-50 border-rose-200' },
  CANCELLED: { label: 'Cancelled', tone: 'text-rose-700 bg-rose-50 border-rose-200' },
};

export default function LiveTicketPage() {
  const { entryId } = useParams();
  const { token } = useAuth();
  const { socket, isConnected, joinRoom, leaveRoom } = useSocket();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError(null);
      const trackToken = sessionStorage.getItem(`queueless_tracktoken_${entryId}`) || undefined;
      const res = await queueApi.trackEntry(entryId, trackToken);
      setData(res?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load ticket.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [entryId]);

  useEffect(() => { load(false); }, [load]);
  useEffect(() => {
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [load]);

  // Live updates for authenticated customers: join the private ticket room and
  // refresh silently (guests keep the polling fallback; room joins require auth).
  useEffect(() => {
    if (!socket || !isConnected || !token || !entryId) return undefined;
    const ticketRoom = `ticket:${entryId}`;
    joinRoom(ticketRoom);

    const refresh = () => load(true);
    socket.on('ticket:updated', refresh);
    socket.on('ticket:called', refresh);
    socket.on('queue:position_changed', refresh);

    return () => {
      leaveRoom(ticketRoom);
      socket.off('ticket:updated', refresh);
      socket.off('ticket:called', refresh);
      socket.off('queue:position_changed', refresh);
    };
  }, [socket, isConnected, token, entryId, joinRoom, leaveRoom, load]);

  const handleCancel = async () => {
    try {
      setBusy(true);
      const trackToken = sessionStorage.getItem(`queueless_tracktoken_${entryId}`) || undefined;
      await queueApi.cancelTicket(entryId, trackToken);
      setConfirmCancel(false);
      await load(true);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to cancel ticket.');
      setConfirmCancel(false);
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    try {
      setBusy(true);
      setError(null);
      const trackToken = sessionStorage.getItem(`queueless_tracktoken_${entryId}`) || undefined;
      await queueApi.completeTicket(entryId, trackToken);
      await load(true);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to mark ticket as completed.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
        <p className="text-sm text-text-muted">Loading ticket...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center p-6">
        <div className="bg-white border border-border-default rounded-2xl p-8 text-center max-w-md w-full">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">Ticket Not Found</h2>
          <p className="text-sm text-text-muted mb-5">{error}</p>
          <button onClick={() => load(false)} className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold">Try again</button>
        </div>
      </div>
    );
  }

  const entry = data?.entry;
  const peopleAhead = data?.peopleAhead ?? 0;
  const est = data?.estimation?.estimatedWaitMinutes ?? 0;
  const status = entry?.status || 'WAITING';
  const meta = STATUS_META[status] || { label: status, tone: 'text-slate-700 bg-slate-50 border-slate-200' };
  const service = entry?.serviceId;
  const counter = entry?.assignedCounterId;
  const canCancel = status === 'WAITING';

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center">
              <Ticket className="w-5 h-5 text-brand-600" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Live Ticket</h1>
              <p className="text-xs text-text-muted">Track your place in the queue</p>
            </div>
          </div>
          <button onClick={() => load(true)} className="p-2 rounded-lg border border-border-default hover:bg-bg-secondary" title="Refresh">
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        <div className="bg-white border border-border-default rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-xs uppercase tracking-wide text-text-muted font-semibold">Token number</p>
              <p className="text-4xl font-black font-mono text-brand-700 mt-1">{entry?.tokenNumber || '—'}</p>
            </div>
            <span className={`inline-flex items-center px-3 py-1.5 rounded-full border text-xs font-bold ${meta.tone}`}>
              {meta.label}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-bg-secondary border border-border-default text-center">
              <Users className="w-4 h-4 text-brand-600 mx-auto mb-1" />
              <p className="text-2xl font-bold">{status === 'WAITING' ? peopleAhead : 0}</p>
              <p className="text-[11px] text-text-muted font-semibold">People ahead</p>
            </div>
            <div className="p-4 rounded-xl bg-bg-secondary border border-border-default text-center">
              <Clock className="w-4 h-4 text-brand-600 mx-auto mb-1" />
              <p className="text-2xl font-bold">{status === 'WAITING' ? `~${est}m` : '—'}</p>
              <p className="text-[11px] text-text-muted font-semibold">Est. wait</p>
            </div>
          </div>

          <div className="space-y-2 text-sm border-t border-border-default pt-4">
            <div className="flex justify-between gap-4"><span className="text-text-muted">Service</span><span className="font-medium text-text-primary">{service?.name || 'Service'}</span></div>
            <div className="flex justify-between gap-4"><span className="text-text-muted">Counter</span><span className="font-medium text-text-primary">{counter?.name || (counter?.counterNumber ? `Counter ${counter.counterNumber}` : 'Assigned at call')}</span></div>
            {entry?.customerName && <div className="flex justify-between gap-4"><span className="text-text-muted">Name</span><span className="font-medium text-text-primary">{entry.customerName}</span></div>}
          </div>

          {status === 'CALLED' && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5" />
              <div>
                <p className="font-semibold text-emerald-800">Please proceed to the counter</p>
                <p className="text-sm text-emerald-700">Your token has been called.</p>
              </div>
            </div>
          )}
          {status === 'COMPLETED' && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5" />
              <p className="font-semibold text-emerald-800">This ticket is completed. Thank you.</p>
            </div>
          )}
          {(status === 'CANCELLED' || status === 'SKIPPED' || status === 'NO_SHOW') && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-rose-600 mt-0.5" />
              <p className="font-semibold text-rose-800">This ticket is {meta.label.toLowerCase()}.</p>
            </div>
          )}

          {(status === 'CALLED' || status === 'IN_SERVICE') && (
            <div className="pt-2">
              <button onClick={handleComplete} disabled={busy} className="w-full px-4 py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50">
                {busy ? 'Updating...' : "I'm done / Mark as completed"}
              </button>
              <p className="text-xs text-text-muted mt-2 text-center">Finished your work at the counter? Mark this ticket as completed.</p>
            </div>
          )}

          {canCancel && (
            <div className="pt-2">
              {!confirmCancel ? (
                <button onClick={() => setConfirmCancel(true)} disabled={busy} className="w-full px-4 py-3 rounded-xl border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 disabled:opacity-50">
                  Cancel ticket
                </button>
              ) : (
                <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 space-y-3">
                  <p className="text-sm text-rose-800 font-medium">Cancel this ticket? You will lose your place in the queue.</p>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmCancel(false)} disabled={busy} className="flex-1 px-3 py-2 rounded-lg border border-border-default bg-white text-sm font-semibold">Keep ticket</button>
                    <button onClick={handleCancel} disabled={busy} className="flex-1 px-3 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold disabled:opacity-50">
                      {busy ? 'Cancelling...' : 'Yes, cancel'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="text-center">
          <Link to="/directory" className="text-sm text-brand-600 hover:underline inline-flex items-center gap-1"><Building2 className="w-4 h-4" />Browse organizations</Link>
        </div>
      </div>
    </div>
  );
}
