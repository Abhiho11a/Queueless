import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { appointmentApi } from '../../api/appointment.api';
import { customerApi } from '../../api/customer.api';
import {
  History,
  Calendar,
  CheckCircle2,
  CalendarX,
  AlertCircle,
  Loader2,
  Search,
  Building2,
  Plus,
} from 'lucide-react';

const FILTER_TABS = [
  { key: 'ALL', label: 'All Visits', icon: History },
  { key: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
  { key: 'CANCELLED', label: 'Cancelled', icon: CalendarX },
  { key: 'NO_SHOW', label: 'No-Show', icon: AlertCircle },
];

export default function CustomerHistoryPage() {
  const [tab, setTab] = useState('ALL');
  const [query, setQuery] = useState('');
  const [appointments, setAppointments] = useState([]);
  const [activeEntries, setActiveEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const [apptRes, statsRes] = await Promise.all([
          appointmentApi.getMyAppointments(),
          customerApi.getActiveQueue(),
        ]);
        const appts = (apptRes.data || []).filter((a) =>
          ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status)
        );
        setAppointments(appts);

        // Active walk-in entries are fetched via a lightweight existence check
        setActiveEntries(statsRes.data?.entry ? [statsRes.data.entry] : []);
      } catch (err) {
        setError(err?.message || 'Failed to load your history.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const pastEntries = useMemo(() => activeEntries.map((e) => ({
    _id: e._id,
    kind: 'queue',
    status: e.status,
    title: e.serviceId?.name || 'Queue visit',
    org: e.organizationId?.name || '',
    branch: e.branchId?.name || '',
    date: e.joinedAt || e.createdAt,
    token: e.tokenNumber,
  })), [activeEntries]);

  const pastAppointments = useMemo(() => appointments.map((a) => ({
    _id: a._id,
    kind: 'appointment',
    status: a.status,
    title: a.serviceId?.name || 'Appointment',
    org: a.organizationId?.name || '',
    branch: a.branchId?.name || '',
    date: a.appointmentDate,
    time: a.timeSlot?.startTime,
    token: a.queueEntryId?.tokenNumber,
  })), [appointments]);

  const combined = useMemo(() => {
    const all = [...pastAppointments, ...pastEntries];
    const filtered = tab === 'ALL' ? all : all.filter((i) => i.status === tab);
    if (!query.trim()) return filtered;
    const q = query.toLowerCase();
    return filtered.filter((i) =>
      [i.title, i.org, i.branch, i.token, i.date]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [pastAppointments, pastEntries, tab, query]);

  const counts = useMemo(() => ({
    ALL: pastAppointments.length + pastEntries.length,
    COMPLETED: [...pastAppointments, ...pastEntries].filter((i) => i.status === 'COMPLETED').length,
    CANCELLED: [...pastAppointments, ...pastEntries].filter((i) => i.status === 'CANCELLED').length,
    NO_SHOW: [...pastAppointments, ...pastEntries].filter((i) => i.status === 'NO_SHOW').length,
  }), [pastAppointments, pastEntries]);

  const statusClass = (s) => {
    if (s === 'COMPLETED') return 'bg-success/10 text-success/80 border-success/30';
    if (s === 'CANCELLED') return 'bg-danger/10 text-danger/80 border-danger/30';
    return 'bg-bg-card/50 text-text-muted border-border-default';
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 bg-bg-primary">
      <div>
        <h1 className="text-2xl font-black text-text-primary tracking-tight flex items-center gap-2">
          <History className="w-6 h-6 text-accent-primary" />
          Visit History
        </h1>
        <p className="text-xs text-text-muted mt-1">
          All your completed, cancelled, and no-show visits across organizations.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-bg-card/50 border border-border-default rounded-2xl p-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {FILTER_TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tab === key
                  ? 'text-accent-primary shadow-md shadow-accent-primary/30 font-bold'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'}
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
              <span className="text-xs font-mono px-1.5 py-0.5 rounded-full bg-bg-card text-text-muted">
                {counts[key] || 0}
              </span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-text-muted-var absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search visits..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-bg-card/80 border border-border-default rounded-xl text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 transition"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/20 text-danger/80 flex items-center gap-3">
          <AlertCircle className="w-4 h_4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="min-h-[300px] flex flex-col items-center justify-center p-12 bg-bg-card/30 border border-border-default rounded-3xl">
          <Loader2 className="w-8 h_8 text-accent-primary animate-spin mb-3" />
          <p className="text-xs text-text-muted-var font-medium">Loading your history&hellip;</p>
        </div>
      ) : combined.length === 0 ? (
        <div className="text-center py-16 px-6 bg-bg-card/30 border border-border-default rounded-3xl">
          <div className="w-14 h_14 mx-auto rounded-3xl bg-bg-card border border-border-default flex items-center justify-center mb_4">
            <Calendar className="w-7 h_7 text-text-muted" />
          </div>
          <h3 className="text-base font-bold text-text-primary mb-1.5">No past visits yet</h3>
          <p className="text-xs text-text-muted-var mb-6 max-w-sm mx-auto">
            Your completed and cancelled visits will appear here once you start using queues and appointments.
          </p>
          <Link
            to="/directory"
            className="px-5 py_2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/40 text-text-primary text-xs font-bold transition inline-flex items-center gap-2 shadow-md shadow-accent-primary/20"
          >
            <Plus className="w-3.5 h-3.5" />
            Explore Services
          </Link>
        </div>
      ) : (
        <div className="bg_bg-card/40 border border-border-default rounded-3xl divide-y divide-border-border-default/80 overflow-hidden">
          {combined.map((item) => (
            <div key={`${item.kind}-${item._id}`} className="px-5 py_4 flex items-center justify-between hover:bg_bg-card/50 transition">
              <div className="min-w-0 pr_4">
                <div className="flex items-center gap_2">
                  <span className="text-xs font-bold text-text-primary-var truncate">{item.title}</span>
                  {item.kind === 'queue' && (
                    <span className="text-xs font-mono px-1.5 py_0.5 rounded-full bg_accent-primary/10 text_accent-primary/60 border border-accent-primary/30">
                      {item.token}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text_text-muted-var flex items-center gap_1.5 mt-0.5 truncate">
                  {item.org && (
                    <>
                      <Building2 className="w_3 h_3 text_text-muted_600" />
                      <span>{item.org}</span>
                    </>
                  )}
                  {item.branch && (
                    <>
                      <span>&bull;</span>
                      <span>{item.branch}</span>
                    </>
                  )}
                  <span>&bull;</span>
                  <span className="font-mono">{item.date}</span>
                  {item.time && <span className="font-mono">· {item.time}</span>}
                </span>
              </div>
              <span className="px-2_5 py_1 rounded-full text-[10px] font-bold border flex-shrink-0 statusClass(item.status)">
                {item.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}