import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { customerApi } from '../../api/customer.api';
import { queueApi } from '../../api/queue.api';
import { useSocket } from '../../context/SocketContext';
import {
  Ticket,
  Clock,
  Users,
  Building2,
  AlertCircle,
  Loader2,
  CheckCircle2,
  XCircle,
  Compass,
  ChevronRight,
  ShieldCheck,
  BellRing,
} from 'lucide-react';

function StatusConfig() {
  return {
    WAITING: { label: 'Waiting in Queue', cls: 'bg-warning/10 text-warning border-warning/30' },
    CALLED: { label: 'Proceed to Counter', cls: 'bg-status-success/15 text-status-success border-status-success/40' },
    IN_SERVICE: { label: 'Being Served', cls: 'bg-accent-primary/15 text-accent-primary border-accent-primary/40' },
  };
}

export default function MyQueuePage() {
  const { socket, joinRoom, leaveRoom } = useSocket();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const fetchActive = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await customerApi.getActiveQueue();
      setData(res.data || null);
      setError(null);
    } catch (err) {
      if (!silent) setError(err?.message || 'Unable to load your queue.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActive(false);
  }, [fetchActive]);

  useEffect(() => {
    const t = setInterval(() => {
      fetchActive(true);
    }, 20000);
    return () => clearInterval(t);
  }, [fetchActive]);

  // Real-time sync on the active ticket
  useEffect(() => {
    if (!socket || !data?.entry?._id) return;
    const ticketRoom = `ticket:${data.entry._id}`;
    if (joinRoom) joinRoom(ticketRoom);

    const refresh = () => fetchActive(true);
    socket.on('ticket:updated', refresh);
    socket.on('ticket:called', refresh);
    socket.on('queue:state_changed', refresh);
    socket.on('queue:position_changed', refresh);

    return () => {
      if (leaveRoom) leaveRoom(ticketRoom);
      socket.off('ticket:updated', refresh);
      socket.off('ticket:called', refresh);
      socket.off('queue:state_changed', refresh);
      socket.off('queue:position_changed', refresh);
    };
  }, [socket, data?.entry?._id, joinRoom, leaveRoom, fetchActive]);

  const handleCancel = async () => {
    if (!data?.entry) return;
    if (!window.confirm(`Leave the queue? You will lose Token ${data.entry.tokenNumber}.`)) return;
    try {
      setCancelling(true);
      const trackToken = sessionStorage.getItem(`queueless_tracktoken_${data.entry._id}`) || undefined;
      await queueApi.cancelTicket(data.entry._id, trackToken);
      await fetchActive(true);
    } catch (err) {
      setError(err?.message || 'Failed to cancel ticket.');
    } finally {
      setCancelling(false);
    }
  };

  const handleComplete = async () => {
    if (!data?.entry) return;
    try {
      setCancelling(true);
      const trackToken = sessionStorage.getItem(`queueless_tracktoken_${data.entry._id}`) || undefined;
      await queueApi.completeTicket(data.entry._id, trackToken);
      await fetchActive();
    } catch (err) {
      setError(err?.message || 'Failed to mark ticket as completed.');
    } finally {
      setCancelling(false);
    }
  };

  /* ─── Loading ──────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-accent-primary animate-spin" />
        <p className="text-xs text-text-muted font-medium">Checking your queue&hellip;</p>
      </div>
    );
  }

  /* ─── Error ────────────────────────────────────────────── */
  if (error) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="bg-bg-card/60 border border-border-default rounded-3xl p-8 text-center max-w-sm w-full">
          <AlertCircle className="w-10 h-10 text-danger mx-auto mb-3" />
          <h2 className="text-base font-bold text-text-primary">Couldn't load your queue</h2>
          <p className="text-xs text-text-muted mb-5">{error}</p>
          <button
            onClick={() => {
              setLoading(true);
              fetchActive(false);
            }}
            className="px-4 py-2 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-bold transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  /* ─── Empty state (no active token) ────────────────────── */
  if (!data?.entry) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <div className="text-center bg-bg-card/40 border border-border-default rounded-3xl p-10">
          <div className="w-14 h-14 mx-auto rounded-3xl bg-bg-card border border-border-default flex items-center justify-center mb-4">
            <Ticket className="w-7 h-7 text-text-muted" />
          </div>
          <h2 className="text-lg font-bold text-text-primary">No Active Token</h2>
          <p className="text-xs text-text-muted mb-6 max-w-sm mx-auto">
            You don't have a queue token right now. Explore organizations, pick a service, and grab a digital ticket.
          </p>
          <Link
            to="/directory"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/40 text-text-primary text-xs font-bold transition shadow-md shadow-accent-primary/20"
          >
            <Compass className="w-3.5 h-3.5" />
            Explore Services
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  const { entry, peopleAhead, estimation, currentServing } = data;
  const statusConfig = StatusConfig();
  const statusInfo = statusConfig[entry.status] || statusConfig.WAITING;
  const isWaiting = entry.status === 'WAITING';
  const estimateText = estimation?.estimatedWaitMinutes != null
    ? `~${estimation.estimatedWaitMinutes} min`
    : '—';

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6 bg-bg-primary">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-text-primary tracking-tight">My Queue</h1>
        <p className="text-xs text-text-muted mt-1">Live state of your current digital ticket.</p>
      </div>

      {/* Active token card */}
      <div className="bg-bg-card/80 border border-border-default rounded-3xl p-6 shadow-md backdrop-blur overflow-hidden relative">
        <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-accent-primary/5 blur-2xl pointer-events-none" />

        <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
          <span className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border ${statusInfo.cls}`}>
            {entry.status === 'CALLED' ? (
              <BellRing className="w-3.5 h-3.5 animate-bounce" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            {statusInfo.label}
          </span>
          <div className="flex items-center gap-2">
            {(entry.status === 'CALLED' || entry.status === 'IN_SERVICE') && (
              <button
                onClick={handleComplete}
                disabled={cancelling}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                I'm done
              </button>
            )}
            {(isWaiting || entry.status === 'SKIPPED' || entry.status === 'NO_SHOW') && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="text-xs font-semibold text-danger hover:text-danger transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-4 h-4" />}
                {isWaiting ? 'Leave Queue' : 'Clear ticket'}
              </button>
            )}
          </div>
        </div>

        <div className="text-center my-6">
          <span className="text-xs font-bold text-text-muted-var uppercase tracking-widest block mb-1">Token Number</span>
          <span className="text-6xl font-black tracking-tight text-accent-primary">
            {entry.tokenNumber}
          </span>
          <p className="text-xs text-text-muted-var mt-2 font-semibold">{entry.customerName}</p>
        </div>

        {isWaiting && (
          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="p-4 rounded-xl bg-bg-card border border-border-default text-center">
              <Users className="w-4 h-4 text-accent-primary mx-auto mb-1.5" />
              <span className="text-2xl font-black text-text-primary block leading-tight">{peopleAhead}</span>
              <span className="text-xs text-text-muted-var font-semibold">People Ahead</span>
            </div>
            <div className="p-4 rounded-xl bg-bg-card border border-border-default text-center">
              <Clock className="w-4 h-4 text-accent-primary mx-auto mb-1.5" />
              <span className="text-2xl font-black text-text-primary block leading-tight font-mono">{estimateText}</span>
              <span className="text-xs text-text-muted-var font-semibold">Est. Wait</span>
            </div>
            <div className="p-4 rounded-xl bg-bg-card border border-border-default text-center">
              <Ticket className="w-4 h-4 text-emerald-600 mx-auto mb-1.5" />
              <span className="text-xl font-black text-text-primary block leading-tight font-mono">{currentServing?.tokenNumber || '?'}</span>
              <span className="text-xs text-text-muted-var font-semibold">Now Serving</span>
            </div>
          </div>
        )}

        {isWaiting && peopleAhead === 0 && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-status-success/10 border border-status-success/30 mb-5">
            <CheckCircle2 className="w-4 h-4 text-status-success flex-shrink-0" />
            <span className="text-xs font-semibold text-status-success">You're next! Please stay ready.</span>
          </div>
        )}

        <div className="border-t border-border-default/80 pt-4 space-y-2.5 text-xs text-text-muted-var">
          <div className="flex justify-between items-center">
            <span>Service</span>
            <span className="font-semibold text-text-primary">{entry.serviceId?.name || 'Service'}</span>
          </div>
          {entry.organizationId?.name && (
            <div className="flex justify-between items-center">
              <span className="flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Organization</span>
              <span className="font-semibold text-text-primary">{entry.organizationId.name}</span>
            </div>
          )}
          {entry.branchId?.name && (
            <div className="flex justify-between items-center">
              <span>Branch</span>
              <span className="font-semibold text-text-primary">{entry.branchId.name}</span>
            </div>
          )}
          {(entry.assignedCounterId?.name || entry.assignedCounterId?.counterNumber) && (
            <div className="flex justify-between items-center">
              <span>Counter</span>
              <span className="font-semibold text-text-primary">
                {entry.assignedCounterId.name || `#${entry.assignedCounterId.counterNumber}`}
              </span>
            </div>
          )}
        </div>

        <Link
          to={`/ticket/${entry._id}`}
          className="mt-5 w-full py-3 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-bold text-center transition flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/25"
        >
          <Ticket className="w-4 h-4" />
          Open Full Ticket View
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      {/* ETA explainer */}
      {isWaiting && (
        <details className="bg-bg-card/40 border border-border-default rounded-2xl p-4 text-xs text-text-muted-var">
          <summary className="font-semibold text-text-muted-var cursor-pointer">Why this waiting-time estimate?</summary>
          <div className="mt-3 leading-relaxed space-y-1.5">
            <p>
              The estimate is computed from the <span className="text-text-primary font-semibold">{peopleAhead}</span> customers ahead of
              you and the typical duration for this service. It refreshes live as the queue changes.
            </p>
            <p className="text-text-muted-var">
              Estimates are approximate and can change when customers are skipped, no-show, or take longer than expected.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}