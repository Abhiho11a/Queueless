import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { queueApi } from '../../api/queue.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import { useQueueSocket } from '../../hooks/useQueue';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Monitor,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';

export default function StaffConsolePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [counters, setCounters] = useState([]);
  const [selectedCounterId, setSelectedCounterId] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const prevCurrentIdRef = useRef(null);
  const [customerCompletedMsg, setCustomerCompletedMsg] = useState(null);

  const selectedCounter = useMemo(
    () => counters.find((c) => String(c._id) === String(selectedCounterId)) || null,
    [counters, selectedCounterId]
  );

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setActionError(null);
      const res = await hierarchyApi.getCounters();
      const list = res?.data || [];
      setCounters(list);
      if (!selectedCounterId && list.length > 0) {
        setSelectedCounterId(list[0]._id);
      } else if (selectedCounterId && !list.some((c) => String(c._id) === String(selectedCounterId))) {
        setSelectedCounterId(list[0]?._id || null);
      }
    } catch (err) {
      if (!silent) setActionError(err?.message || 'Failed to load your counters.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedCounterId]);

  const loadWaiting = useCallback(async (counterId) => {
    if (!counterId) {
      setWaiting([]);
      return;
    }
    try {
      const res = await queueApi.getWaitingEntries();
      const all = res?.data || [];
      setWaiting(all.filter((e) => String(e.assignedCounterId?._id || e.assignedCounterId || e.counterId?._id || e.counterId) === String(counterId)));
    } catch {
      // keep previous list
    }
  }, []);

  useEffect(() => { load(false); }, [load]);
  useEffect(() => { loadWaiting(selectedCounterId); }, [selectedCounterId, loadWaiting]);
  useEffect(() => {
    if (!selectedCounterId) return undefined;
    const t = setInterval(() => {
      loadWaiting(selectedCounterId);
      load(true);
    }, 15000);
    return () => clearInterval(t);
  }, [selectedCounterId, loadWaiting, load]);

  useQueueSocket({
    counterId: selectedCounterId,
    onQueueStateChanged: () => { loadWaiting(selectedCounterId); load(true); },
    onTokenCalled: () => { loadWaiting(selectedCounterId); load(true); },
    onTicketUpdated: () => { loadWaiting(selectedCounterId); load(true); },
  });

  const act = async (fn, successMsg) => {
    try {
      setBusy(true);
      setActionError(null);
      setActionMessage(null);
      await fn();
      setActionMessage(successMsg);
      await Promise.all([load(true), loadWaiting(selectedCounterId)]);
    } catch (err) {
      setActionError(err?.message || 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const callNext = () => act(() => queueApi.callNext(selectedCounterId), 'Next customer called.');
  const complete = (entryId) => act(() => queueApi.updateStatus(entryId, 'COMPLETED'), 'Ticket completed.');
  const skip = (entryId) => act(() => queueApi.updateStatus(entryId, 'SKIPPED'), 'Ticket skipped.');
  const noShow = (entryId) => act(() => queueApi.updateStatus(entryId, 'NO_SHOW'), 'Marked as no-show.');

  const current = waiting.find((e) => e.status === 'CALLED' || e.status === 'IN_SERVICE') || null;
  const queue = waiting.filter((e) => e.status === 'WAITING');

  useEffect(() => {
    const prevId = prevCurrentIdRef.current;
    const nowId = current?._id || null;
    if (prevId && !nowId) {
      setCustomerCompletedMsg('The previous ticket was completed. You can call the next customer.');
    }
    if (nowId) {
      setCustomerCompletedMsg(null);
    }
    prevCurrentIdRef.current = nowId;
  }, [current?._id]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border-default bg-white/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div>
            <h1 className="font-bold text-lg flex items-center gap-2"><Monitor className="w-5 h-5 text-brand-600" />Staff Console</h1>
            <p className="text-xs text-text-muted">{user?.name || user?.email || 'Staff'}</p>
          </div>
          <button onClick={handleLogout} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border-default text-sm hover:bg-bg-secondary">
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {actionMessage && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {actionMessage}
          </div>
        )}
        {actionError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {actionError}
          </div>
        )}
        {customerCompletedMsg && !current && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {customerCompletedMsg}
          </div>
        )}

        {counters.length === 0 ? (
          <div className="bg-white border border-border-default rounded-2xl p-8 text-center">
            <Monitor className="w-10 h-10 text-text-muted mx-auto mb-3" />
            <h2 className="font-semibold">No counter assigned</h2>
            <p className="text-sm text-text-muted mt-1">No counter is available for this account in the organization.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Your counters</h2>
                <button onClick={() => { load(true); loadWaiting(selectedCounterId); }} className="p-2 rounded-lg hover:bg-bg-secondary" title="Refresh"><RefreshCw className="w-4 h-4" /></button>
              </div>
              {counters.map((c) => {
                const active = String(c._id) === String(selectedCounterId);
                const qc = c.queueConfiguration || {};
                return (
                  <button key={c._id} onClick={() => setSelectedCounterId(c._id)}
                    className={`w-full text-left p-4 rounded-xl border transition ${active ? 'border-brand-500 bg-brand-50' : 'border-border-default bg-white hover:border-brand-200'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{c.name || c.counterNumber || 'Counter'}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${c.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>{c.status}</span>
                    </div>
                    <p className="text-xs text-text-muted mt-1">{c.category || 'General'}</p>
                    <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-text-muted">
                      <span>Duration: ~{qc.estimatedServiceDuration ?? 15} min</span>
                      <span>Capacity: {qc.maxQueueCapacity > 0 ? qc.maxQueueCapacity : 'Unlimited'}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-2 space-y-4">
              <div className="bg-white border border-border-default rounded-2xl p-5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-text-muted font-semibold">Selected counter</p>
                    <h2 className="text-xl font-bold">{selectedCounter?.name || 'Counter'}</h2>
                    <p className="text-sm text-text-muted">{selectedCounter?.category || 'General'}{selectedCounter?.description ? ` · ${selectedCounter.description}` : ''}</p>
                  </div>
                  <button disabled={busy || !selectedCounterId} onClick={callNext}
                    className="px-4 py-2.5 rounded-xl bg-brand-600 text-white font-semibold disabled:opacity-50 inline-flex items-center gap-2">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ticket className="w-4 h-4" />} Call next
                  </button>
                </div>
              </div>

              <div className="bg-white border border-border-default rounded-2xl p-5">
                <h3 className="font-semibold mb-3 flex items-center gap-2"><Users className="w-4 h-4 text-brand-600" />Now serving</h3>
                {!current ? (
                  <p className="text-sm text-text-muted">No customer is currently called.</p>
                ) : (
                  <div className="p-4 rounded-xl bg-brand-50 border border-brand-100 space-y-4">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div>
                        <p className="text-2xl font-bold font-mono text-brand-700">{current.tokenNumber}</p>
                        <p className="text-sm font-medium text-text-primary mt-1">{current.customerName || 'Customer'}</p>
                        <p className="text-xs text-text-muted mt-0.5">
                          Status: <span className="font-semibold">{current.status === 'CALLED' ? 'Called (waiting for confirmation)' : current.status === 'IN_SERVICE' ? 'In service' : current.status}</span>
                        </p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        <button disabled={busy} onClick={() => complete(current._id)} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">Complete</button>
                        <button disabled={busy} onClick={() => skip(current._id)} className="px-3 py-2 rounded-lg bg-amber-500 text-white text-sm font-semibold disabled:opacity-50">Skip</button>
                        <button disabled={busy} onClick={() => noShow(current._id)} className="px-3 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold disabled:opacity-50">No-show</button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                      <div className="bg-white/70 rounded-lg border border-brand-100 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">Phone</p>
                        <p className="font-medium text-text-primary">{current.customerPhone || '—'}</p>
                      </div>
                      <div className="bg-white/70 rounded-lg border border-brand-100 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">Email</p>
                        <p className="font-medium text-text-primary break-all">{current.customerEmail || '—'}</p>
                      </div>
                      <div className="bg-white/70 rounded-lg border border-brand-100 px-3 py-2">
                        <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">Entry type</p>
                        <p className="font-medium text-text-primary">{(current.entryType || 'WALK_IN').replace('_', ' ')}</p>
                      </div>
                    </div>
                    {current.status === 'CALLED' && (
                      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                        Customer has been called and has not marked "I'm done" yet. Complete/skip/no-show when appropriate.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-white border border-border-default rounded-2xl p-5">
                <h3 className="font-semibold mb-3 flex items-center gap-2"><Clock className="w-4 h-4 text-brand-600" />Waiting queue ({queue.length})</h3>
                {queue.length === 0 ? (
                  <p className="text-sm text-text-muted">No customers waiting.</p>
                ) : (
                  <div className="space-y-2">
                    {queue.map((entry) => (
                      <div key={entry._id} className="flex items-center justify-between p-3 rounded-xl border border-border-default">
                        <div>
                          <p className="font-mono font-semibold">{entry.tokenNumber}</p>
                          <p className="text-xs text-text-muted">{entry.customerName || 'Customer'}</p>
                        </div>
                        <span className="text-xs text-text-muted">{entry.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
