import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { queueApi } from '../../api/queue.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import { appointmentApi } from '../../api/appointment.api';
import { useAuth } from '../../context/AuthContext';
import {
  Monitor,
  Volume2,
  Play,
  CheckCircle2,
  SkipForward,
  UserX,
  Clock,
  Radio,
  Users,
  Loader2,
  AlertCircle,
  RefreshCw,
  CalendarDays,
  History,
  LogOut,
} from 'lucide-react';

import { useQueueSocket } from '../../hooks/useQueue';
import { useAppointmentUpdates } from '../../hooks/useAppointmentUpdates';
import { reconcileActiveEntry } from '../../utils/staffConsoleState';

export default function StaffConsolePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [counters, setCounters] = useState([]);
  const [selectedCounter, setSelectedCounter] = useState(null);
  const [counterStatus, setCounterStatus] = useState('INACTIVE');

  // Active serving & waiting states
  const [activeEntry, setActiveEntry] = useState(null);
  const [waitingEntries, setWaitingEntries] = useState([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // Internal workbench tabs.
  const [activeTab, setActiveTab] = useState('queue');
  const [deskAppointments, setDeskAppointments] = useState(null);
  const [myHistory, setMyHistory] = useState(null);
  const [appointmentActionId, setAppointmentActionId] = useState(null);

  // Timer reference for live service duration
  const timerRef = useRef(null);
  // Latest active-entry id for the poll/socket refresh below: the fetch
  // callback must not close over a stale `activeEntry`.
  const activeEntryIdRef = useRef(null);

  useEffect(() => {
    activeEntryIdRef.current = activeEntry?._id || null;
  }, [activeEntry]);

  // Subscribe to real-time socket events for the selected counter's queue.
  useQueueSocket({
    counterId: selectedCounter?._id,
    onQueueStateChanged: () => fetchQueueData(),
    onTokenCalled: () => fetchQueueData(),
    onTicketUpdated: () => fetchQueueData(),
  });

  // Load organization counters directly (simplified architecture:
  // Organization -> Counters; staff assigned to counters, no branch dependency).
  const loadStaffConsole = useCallback(async () => {
    try {
      setLoading(true);
      const countersRes = await hierarchyApi.getCounters();
      const loadedCounters = countersRes.data || [];
      setCounters(loadedCounters);

      // Auto-select the staff member's assigned counter or first available.
      setSelectedCounter((current) => {
        if (current) {
          const fresh = loadedCounters.find((c) => String(c._id) === String(current._id));
          if (fresh) return fresh;
        }
        return loadedCounters.find((c) => String(c.currentStaffId?._id) === String(user?.id)) || loadedCounters[0] || null;
      });
    } catch (err) {
      setError(err.message || 'Failed to load staff console.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadStaffConsole();
  }, [loadStaffConsole]);

  useEffect(() => {
    setCounterStatus(selectedCounter?.status || 'INACTIVE');
  }, [selectedCounter?._id, selectedCounter?.status]);

  // Fetch the organization queue for this counter. Also reconciles the actively
  // served ticket: another staff member/admin may have transitioned it since it
  // was called, and acting on a stale copy must not be possible.
  const fetchQueueData = useCallback(async () => {
    if (!selectedCounter) return;
    try {
      const waitingRes = await queueApi.getWaitingEntries();
      const entries = waitingRes.data || [];
      setWaitingEntries(entries);

      const activeId = activeEntryIdRef.current;
      if (activeId) {
        try {
          const tracked = await queueApi.trackEntry(activeId);
          setActiveEntry((current) => (
            current && String(current._id) === String(activeId)
              ? reconcileActiveEntry(current, tracked?.data?.entry)
              : current
          ));
        } catch {
          // Ticket no longer trackable (deleted/transitioned away): clear it.
          setActiveEntry((current) => (
            current && String(current._id) === String(activeId) ? null : current
          ));
        }
      } else {
        // Recover the ticket this counter is currently serving after a reload.
        const servingId = selectedCounter?.currentServingEntryId;
        const serving = servingId
          ? entries.find((entry) => String(entry._id) === String(servingId))
          : entries.find((entry) => (
            ['CALLED', 'IN_SERVICE'].includes(entry.status)
            && String(entry.assignedCounterId?._id || entry.assignedCounterId || '') === String(selectedCounter._id)
          ));
        if (serving) setActiveEntry(serving);
      }
    } catch (err) {
      console.warn('[StaffConsole] Queue fetch error', err);
    }
  }, [selectedCounter]);

  const loadDeskAppointments = useCallback(async () => {
    if (activeTab !== 'appointments') return;
    try {
      const response = await appointmentApi.getDeskAppointments({});
      setDeskAppointments(response?.data || []);
      setError(null);
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to load appointments.');
    }
  }, [activeTab]);

  const runAppointmentAction = async (action, appointmentId) => {
    try {
      setAppointmentActionId(appointmentId);
      setError(null);
      if (action === 'confirm') await appointmentApi.confirmAppointment(appointmentId);
      if (action === 'check-in') await appointmentApi.staffCheckInAppointment(appointmentId);
      if (action === 'no-show') await appointmentApi.markNoShow(appointmentId);
      setMessage('Appointment updated.');
      await loadDeskAppointments();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Appointment action failed.');
    } finally {
      setAppointmentActionId(null);
    }
  };

  useAppointmentUpdates(loadDeskAppointments);

  useEffect(() => {
    fetchQueueData();
    const interval = setInterval(fetchQueueData, 5000);
    return () => clearInterval(interval);
  }, [fetchQueueData]);

  // Load desk appointments / personal history when the tab is selected.
  useEffect(() => {
    if (activeTab === 'appointments') {
      loadDeskAppointments();
    } else if (activeTab === 'history') {
      queueApi
        .getMyHistory()
        .then((r) => setMyHistory(r?.data || []))
        .catch(() => setMyHistory([]));
    }
  }, [activeTab, loadDeskAppointments]);

  // Elapsed service timer
  useEffect(() => {
    if (activeEntry && activeEntry.status === 'IN_SERVICE') {
      const startTime = activeEntry.serviceStartedAt ? new Date(activeEntry.serviceStartedAt) : new Date();
      timerRef.current = setInterval(() => {
        setElapsedSeconds(Math.round((new Date() - startTime) / 1000));
      }, 1000);
    } else {
      setElapsedSeconds(0);
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeEntry]);

  // Audio chime trigger helper
  const playRecallChime = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
      osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.15); // A5
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.6);
    } catch {
      // Audio chime not supported in this environment.
    }
  };

  // Operational Actions
  const handleCallNext = async () => {
    if (!selectedCounter) return;
    try {
      setActionLoading(true);
      setError(null);
      setMessage(null);
      const res = await queueApi.callNext(selectedCounter._id);

      if (!res.data.entry) {
        setMessage('No waiting customers in queue.');
        setActiveEntry(null);
      } else {
        setActiveEntry(res.data.entry);
        playRecallChime();
        setMessage(`Called ${res.data.entry.tokenNumber} (${res.data.entry.customerName || 'Customer'})`);
      }
      await Promise.all([fetchQueueData(), loadStaffConsole()]);
    } catch (err) {
      setError(err.message || 'Call Next failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRecall = async () => {
    if (!activeEntry) return;
    try {
      setActionLoading(true);
      await queueApi.recallEntry(activeEntry._id);
      playRecallChime();
      setMessage(`Recalled ${activeEntry.tokenNumber}`);
    } catch (err) {
      setError(err.message || 'Recall failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStatusTransition = async (targetStatus, successMsg) => {
    if (!activeEntry) return;
    try {
      setActionLoading(true);
      setError(null);
      setMessage(null);
      const res = await queueApi.updateStatus(activeEntry._id, targetStatus);
      if (['COMPLETED', 'SKIPPED', 'NO_SHOW', 'CANCELLED'].includes(targetStatus)) {
        setActiveEntry(null);
      } else if (res.data) {
        setActiveEntry(res.data);
      }
      setMessage(successMsg);
      await Promise.all([fetchQueueData(), loadStaffConsole()]);
    } catch (err) {
      setError(err.message || `Failed to transition status to ${targetStatus}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleCounterStatus = async (newStatus) => {
    if (!selectedCounter) return;
    try {
      setCounterStatus(newStatus);
      await hierarchyApi.updateCounterStatus(selectedCounter._id, {
        status: newStatus,
        staffId: user?.id,
      });
      setCounters((prev) => prev.map((counter) => (
        String(counter._id) === String(selectedCounter._id)
          ? { ...counter, status: newStatus }
          : counter
      )));
    } catch (err) {
      console.error('Counter status toggle failed', err);
      setError(err?.message || 'Failed to update counter status.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-accent-primary animate-spin" />
      </div>
    );
  }

  const waitingOnly = waitingEntries.filter((entry) => entry.status === 'WAITING');

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary p-6 max-w-7xl mx-auto space-y-8">
      {/* Top Header & Desk Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-default pb-5">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
            <Monitor className="w-6 h-6 text-accent-primary" />
            Counter & Staff Operational Console
          </h1>
          <p className="text-xs text-text-muted mt-1">
            Logged in as <span className="text-text-primary font-semibold">{user?.name}</span> ({user?.role})
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {counters.length > 0 && (
            <div className="flex items-center space-x-2 bg-bg-card border border-border-default rounded-xl px-3 py-1.5 text-xs">
              <Monitor className="w-3.5 h-3.5 text-accent-primary" />
              <select
                value={selectedCounter?._id || ''}
                onChange={(e) => {
                  const selected = counters.find((c) => String(c._id) === e.target.value);
                  setSelectedCounter(selected || null);
                  setActiveEntry(null);
                }}
                className="bg-transparent text-xs font-semibold text-text-primary focus:outline-none cursor-pointer"
              >
                {counters.map((c) => (
                  <option key={c._id} value={c._id} className="bg-bg-card text-text-primary">
                    {c.name || c.counterNumber}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center p-1 rounded-xl bg-bg-card border border-border-default text-xs w-fit">
            {['ACTIVE', 'INACTIVE'].map((st) => (
              <button
                key={st}
                onClick={() => handleToggleCounterStatus(st)}
                className={`px-3 py-1 rounded-lg font-bold text-[10px] transition ${counterStatus === st
                  ? st === 'ACTIVE'
                    ? 'bg-status-success text-white shadow'
                    : 'bg-bg-secondary text-white shadow'
                  : 'text-text-muted hover:text-text-primary'
                  }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border-default text-xs font-semibold hover:bg-bg-secondary"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </div>

      {/* Workbench tabs */}
      <div className="flex items-center gap-2 p-1 rounded-xl bg-bg-card border border-border-default text-xs w-fit">
        {[
          ['queue', 'Live Queue'],
          ['appointments', 'Appointments'],
          ['history', 'My History'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`px-3.5 py-1.5 rounded-lg font-bold transition ${activeTab === key ? 'bg-accent-primary text-white' : 'text-text-muted hover:text-text-primary'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-status-success/10 border border-status-success/20 text-status-success text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{message}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'queue' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Active Serving Console */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-bg-card/60 border border-border-default rounded-3xl p-8 backdrop-blur text-center flex flex-col justify-between min-h-[380px]">
              <div>
                <div className="flex items-center justify-between mb-6">
                  <span className="text-xs font-bold text-text-muted uppercase tracking-wider flex items-center gap-2">
                    <Radio className="w-4 h-4 text-accent-primary animate-pulse" />
                    Currently Serving Desk
                  </span>
                  {activeEntry && activeEntry.status === 'IN_SERVICE' && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-success/10 border border-status-success/20 text-status-success text-xs font-mono font-bold">
                      <Clock className="w-3.5 h-3.5 animate-spin" />
                      {formatTimer(elapsedSeconds)}
                    </span>
                  )}
                </div>

                {activeEntry ? (
                  <div className="my-4">
                    <span className="text-6xl sm:text-7xl font-black tracking-tight text-text-primary bg-gradient-to-r from-accent-primary to-text-secondary/20 bg-clip-text text-transparent">
                      {activeEntry.tokenNumber}
                    </span>
                    <h3 className="text-xl font-bold text-text-primary mt-3">{activeEntry.customerName}</h3>
                    <p className="text-xs text-text-muted mt-1">{activeEntry.customerPhone || 'Walk-In Customer'}</p>

                    <div className="inline-flex items-center gap-2 mt-4 px-3 py-1 rounded-full bg-bg-card/50 border border-border-default/50 text-xs text-text-muted font-semibold">
                      <span>Status:</span>
                      <span className="text-accent-primary uppercase">{activeEntry.status}</span>
                    </div>
                  </div>
                ) : (
                  <div className="my-12">
                    <Users className="w-16 h-16 text-text-muted mx-auto mb-3" />
                    <h3 className="text-lg font-bold text-text-muted">No active ticket at counter</h3>
                    <p className="text-xs text-text-muted mt-1">
                      Click "Call Next Customer" to serve the highest priority waiting ticket.
                    </p>
                  </div>
                )}
              </div>

              {/* Operational Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 border-t border-border-default">
                <button
                  onClick={handleCallNext}
                  disabled={actionLoading}
                  className="py-3 px-4 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/25 transition disabled:opacity-50"
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  <span>Call Next</span>
                </button>

                <button
                  onClick={handleRecall}
                  disabled={!activeEntry || activeEntry.status !== 'CALLED' || actionLoading}
                  className="py-3 px-4 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-muted font-semibold text-xs flex items-center justify-center gap-2 border border-border-default transition disabled:opacity-50"
                >
                  <Volume2 className="w-4 h-4 text-accent-primary" />
                  <span>Recall Chime</span>
                </button>

                <button
                  onClick={() => handleStatusTransition('IN_SERVICE', 'Service started!')}
                  disabled={!activeEntry || activeEntry.status !== 'CALLED' || actionLoading}
                  className="py-3 px-4 rounded-xl bg-status-success hover:bg-status-success/90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-status-success/25 transition disabled:opacity-50"
                >
                  <Clock className="w-4 h-4" />
                  <span>Start Service</span>
                </button>

                <button
                  onClick={() => handleStatusTransition('COMPLETED', 'Service completed!')}
                  disabled={!activeEntry || activeEntry.status !== 'IN_SERVICE' || actionLoading}
                  className="py-3 px-4 rounded-xl bg-status-success hover:bg-status-success/90 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-status-success/25 transition disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete</span>
                </button>
              </div>

              {/* Secondary Skip / No-show Actions */}
              <div className="flex items-center justify-center gap-4 pt-3 text-xs">
                <button
                  onClick={() => handleStatusTransition('SKIPPED', 'Ticket skipped.')}
                  disabled={!activeEntry || actionLoading}
                  className="text-text-muted hover:text-warning flex items-center gap-1 transition disabled:opacity-50"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Skip Ticket</span>
                </button>

                <button
                  onClick={() => handleStatusTransition('NO_SHOW', 'Marked as no-show.')}
                  disabled={!activeEntry || actionLoading}
                  className="text-text-muted hover:text-danger flex items-center gap-1 transition disabled:opacity-50"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Mark No-Show</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Waiting Queue Preview */}
          <div className="space-y-6">
            <div className="bg-bg-card/50 border border-border-default rounded-2xl p-6 backdrop-blur flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-text-primary text-sm flex items-center gap-2">
                    <Users className="w-4 h-4 text-accent-primary" />
                    Waiting Queue ({waitingOnly.length})
                  </h3>
                  <button
                    onClick={fetchQueueData}
                    className="p-1 rounded-lg text-text-muted hover:text-text-primary transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {waitingOnly.length === 0 ? (
                  <div className="text-center py-12 text-text-muted text-xs">
                    No customers waiting for this counter's supported services.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {waitingOnly.map((entry, index) => (
                      <div
                        key={entry._id}
                        className="p-3.5 rounded-xl bg-bg-card border border-border-default flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center space-x-3">
                          <span className="w-6 h-6 rounded-full bg-bg-card text-text-muted font-mono font-bold text-[10px] flex items-center justify-center">
                            #{index + 1}
                          </span>
                          <div>
                            <p className="font-bold text-text-primary text-sm">{entry.tokenNumber}</p>
                            <p className="text-[11px] text-text-muted">{entry.customerName}</p>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded font-mono font-semibold bg-accent-primary/10 text-accent-primary border border-accent-primary/30">
                          {entry.serviceId?.prefix || entry.serviceId?.name || 'QUEUE'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'appointments' && (
        <AppointmentsPanel
          appointments={deskAppointments}
          actionLoadingId={appointmentActionId}
          onAction={runAppointmentAction}
        />
      )}
      {activeTab === 'history' && <HistoryPanel history={myHistory} />}
    </div>
  );
}

// Appointments panel
function AppointmentsPanel({ appointments, actionLoadingId, onAction }) {
  const list = appointments || [];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-text-primary text-sm flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-accent-primary" />
          Today's Appointments (UTC) ({list.length})
        </h3>
      </div>
      {appointments === null ? (
        <div className="text-center py-12 text-text-muted text-xs">Loading appointments...</div>
      ) : list.length === 0 ? (
        <div className="text-center py-12 text-text-muted text-xs">
          No appointments for your assigned branches/services.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {list.map((a) => (
            <div key={a._id} className="flex items-center justify-between p-3.5 rounded-xl bg-bg-card border border-border-default text-xs">
              <div>
                <p className="font-bold text-text-primary">{a.customerName}</p>
                <p className="text-[11px] text-text-muted">
                  {a.timeSlot?.startTime} · {a.serviceId?.name || 'Service'} · {a.customerPhone}
                </p>
                {a.queueEntryId?.tokenNumber && (
                  <p className="text-[11px] text-accent-primary mt-1">Queue token {a.queueEntryId.tokenNumber}</p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className="text-[10px] px-2 py-0.5 rounded-full border bg-accent-primary/10 text-accent-primary border-accent-primary/20 font-semibold">
                  {a.status}
                </span>
                <div className="flex gap-1">
                  {a.status === 'BOOKED' && (
                    <button
                      onClick={() => onAction('confirm', a._id)}
                      disabled={actionLoadingId === a._id}
                      className="px-2 py-1 rounded bg-accent-primary text-white disabled:opacity-50"
                    >
                      Confirm
                    </button>
                  )}
                  {a.status === 'CONFIRMED' && (() => {
                    const startAt = new Date(`${a.appointmentDate}T${a.timeSlot.startTime}:00Z`).getTime();
                    const endAt = new Date(`${a.appointmentDate}T${a.timeSlot.endTime}:00Z`).getTime();
                    const eligible = now >= startAt - 15 * 60000 && now <= endAt + 15 * 60000;
                    return (
                      <button
                        onClick={() => onAction('check-in', a._id)}
                        disabled={!eligible || actionLoadingId === a._id}
                        className="px-2 py-1 rounded bg-status-success/60 text-status-success disabled:opacity-50"
                        title={eligible ? 'Add this appointment to the queue' : 'Check-in opens 15 minutes before the appointment'}
                      >
                        Check in
                      </button>
                    );
                  })()}
                  {['BOOKED', 'CONFIRMED'].includes(a.status) && (() => {
                    const endAt = new Date(`${a.appointmentDate}T${a.timeSlot.endTime}:00Z`).getTime();
                    const eligible = now > endAt + 15 * 60000;
                    return (
                      <button
                        onClick={() => onAction('no-show', a._id)}
                        disabled={!eligible || actionLoadingId === a._id}
                        className="px-2 py-1 rounded bg-bg-card/50 text-text-muted disabled:opacity-50"
                        title={eligible ? 'Mark this appointment as no-show' : 'Available after the appointment grace period'}
                      >
                        No-show
                      </button>
                    );
                  })()}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// My History panel
function HistoryPanel({ history }) {
  const list = history || [];
  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-text-primary text-sm flex items-center gap-2">
          <History className="w-4 h-4 text-accent-primary" />
          My Processing History ({list.length})
        </h3>
      </div>
      {list.length === 0 ? (
        <div className="text-center py-12 text-text-muted text-xs">
          You have not processed any tickets yet.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {list.map((e) => (
            <div key={e._id} className="flex items-center justify-between p-3.5 rounded-xl bg-bg-card border border-border-default text-xs">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-bg-card text-text-muted font-mono font-bold text-xs flex items-center justify-center">
                  {e.tokenNumber}
                </span>
                <div>
                  <p className="font-bold text-text-primary">{e.customerName}</p>
                  <p className="text-[11px] text-text-muted">
                    {e.serviceId?.name || e.assignedCounterId?.category || 'Counter'} · {e.assignedCounterId?.name || e.assignedCounterId?.counterNumber || '—'}
                  </p>
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full border bg-accent-primary/10 text-accent-primary border-accent-primary/20 font-semibold">
                {e.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
