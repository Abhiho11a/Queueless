import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { customerApi } from '../../api/customer.api';
import { appointmentApi } from '../../api/appointment.api';
import { meApi } from '../../api/me.api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import {
  Ticket,
  Calendar,
  Clock,
  Building2,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  LayoutDashboard,
  RefreshCw,
  XCircle,
} from 'lucide-react';

function StatusBadge({ status }) {
  const map = {
    BOOKED: 'bg-accent-primary/10 text-accent-primary border-accent-primary/30',
    CONFIRMED: 'bg-accent-primary/10 text-accent-primary border-accent-primary/30',
    CHECKED_IN: 'bg-status-success/10 text-status-success border-status-success/20',
    IN_QUEUE: 'bg-status-success/10 text-status-success border-status-success/20',
    INACTIVE: 'bg-bg-card text-text-muted border-border-default',
    SUSPENDED: 'bg-danger/10 text-danger border-danger/30',
    COMPLETED: 'bg-status-success/10 text-status-success border-status-success/20',
    CANCELLED: 'bg-danger/10 text-danger border-danger/30',
    NO_SHOW: 'bg-warning/10 text-warning border-warning/30',
  };
  const cls = map[status] || 'bg-bg-secondary text-text-muted border-border-default';
  return (
    <span className={`inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-full border ${cls} uppercase tracking-wide`}>
      {status ? status.replace(/_/g, ' ') : '—'}
    </span>
  );
}

function StatCard({ label, value, icon: Icon, tint, sub, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`text-left bg-bg-card border border-border-default rounded-2xl p-5 transition-all ${
        onClick ? 'hover:border-brand-300 hover:shadow-elevated cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-text-secondary">{label}</span>
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>
          <Icon className="w-5 h-5" />
        </span>
      </div>
      <p className="text-2xl font-extrabold text-text-primary tracking-tight">{value}</p>
      {sub && <p className="text-[11px] text-text-muted mt-1">{sub}</p>}
    </Tag>
  );
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export default function CustomerDashboardPage() {
  const { user } = useAuth();
  const { socket, joinRoom, leaveRoom } = useSocket();
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [upcomingAppointments, setUpcomingAppointments] = useState([]);
  const [recentAppointments, setRecentAppointments] = useState([]);
  const [activeQueue, setActiveQueue] = useState(null);
  const [orgMemberships, setOrgMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchDashboardData = useCallback(async (isSilent = false) => {
    try {
      const [statsRes, upcomingRes, allApptRes, activeRes] = await Promise.all([
        customerApi.getDashboardStats(),
        customerApi.getUpcomingAppointments(),
        appointmentApi.getMyAppointments(),
        customerApi.getActiveQueue(),
      ]);

      setStats(statsRes.data || null);
      setUpcomingAppointments(Array.isArray(upcomingRes.data) ? upcomingRes.data : []);
      setActiveQueue(activeRes.data || null);

      try {
        const memRes = await meApi.listMemberships();
        const activeMems = (memRes?.data?.memberships || []).filter(
          (m) => m.status === 'ACTIVE' && ['ORGANIZATION_OWNER', 'ORGANIZATION_MANAGER', 'BRANCH_MANAGER'].includes(m.role)
        );
        setOrgMemberships(activeMems);
      } catch {
        // Non-blocking: user may not have org memberships
      }

      const all = Array.isArray(allApptRes.data) ? allApptRes.data : [];
      const past = all.filter((a) => ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status));
      setRecentAppointments(past);
      setError(null);
    } catch (err) {
      console.error('[CustomerDashboard] Failed to fetch data', err);
      if (!isSilent) {
        setError(err?.response?.data?.message || 'Unable to load your dashboard data. Please try again.');
      }
    } finally {
      if (!isSilent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  useEffect(() => {
    const userId = user?._id || user?.id;
    if (!userId || !socket) return;
    const userRoom = `user:${userId}`;

    if (joinRoom) {
      joinRoom(userRoom);
    }

    const handleStatsChanged = () => fetchDashboardData(true);
    const handleTicketUpdated = () => fetchDashboardData(true);

    socket.on('customer:stats_changed', handleStatsChanged);
    socket.on('ticket:updated', handleTicketUpdated);
    socket.on('notification:new', handleStatsChanged);
    const appointmentEvents = [
      'appointment:booked',
      'appointment:cancelled',
      'appointment:checked_in',
      'appointment:status_changed',
    ];
    appointmentEvents.forEach((eventName) => socket.on(eventName, handleStatsChanged));

    return () => {
      if (leaveRoom) {
        leaveRoom(userRoom);
      }
      socket.off('customer:stats_changed', handleStatsChanged);
      socket.off('ticket:updated', handleStatsChanged);
      socket.off('notification:new', handleStatsChanged);
      appointmentEvents.forEach((eventName) => socket.off(eventName, handleStatsChanged));
    };
  }, [user?._id, user?.id, socket, joinRoom, leaveRoom, fetchDashboardData]);

  const hasActiveToken = Boolean(activeQueue?.entry);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-8">
      {/* Organization Management Banner */}
      {orgMemberships.length > 0 && (
        <div className="p-5 rounded-3xl bg-bg-card/60 border border-border-default flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-bg-card border border-border-default flex items-center justify-center flex-shrink-0">
              <Building2 className="w-5 h-5 text-accent-primary" />
            </div>
            <div>
              <p className="text-sm font-bold text-text-primary">Organization Workspace Available</p>
              <p className="text-xs text-text-muted mt-0.5">
                You have management access to{' '}
                <span className="font-semibold text-text-primary">
                  {orgMemberships.map((m) => m.organization?.name || 'Organization').join(', ')}
                </span>
                .
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/workspace')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-accent-primary hover:bg-accent-secondary text-white text-sm font-semibold transition flex-shrink-0 shadow-lg shadow-accent-primary/25"
          >
            Open Organization Workspace
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-5 rounded-3xl bg-danger/10 border border-danger/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-danger flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-text-primary">Dashboard Synchronisation Error</p>
              <p className="text-xs text-danger">{error}</p>
            </div>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              setError(null);
              fetchDashboardData(false);
            }}
            className="px-4 py-2 rounded-xl bg-danger/15 hover:bg-danger/25 text-danger text-xs font-bold transition flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Welcome Hero Card */}
      <div className="relative rounded-3xl p-8 sm:p-10 overflow-hidden border border-border-default bg-gradient-to-br from-white via-brand-50 to-indigo-50 shadow-soft">
        <div className="absolute top-0 right-0 w-80 h-80 bg-accent-primary/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-primary/10 border border-accent-primary/20 text-accent-primary text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              Real-Time Verified Activity
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-text-primary mb-2">
              Welcome back, {user?.name?.split(' ')[0] || 'Customer'}!
            </h1>
            <p className="text-sm text-text-muted leading-relaxed max-w-lg">
              Your QueueLess dashboard automatically tracks all your appointments and live virtual
              queue visits in one place.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col sm:items-stretch gap-3 lg:min-w-[220px]">
            {hasActiveToken ? (
              <Link
                to="/customer/my-queue"
                className="px-5 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-700 text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-2"
              >
                <Ticket className="w-4 h-4" />
                View My Active Token
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <Link
                to="/directory"
                className="px-5 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-lg shadow-brand-600/25 transition flex items-center justify-center gap-2"
              >
                <Ticket className="w-4 h-4" />
                Join a Virtual Queue
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              to="/my-appointments"
              className="px-4 py-2.5 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition flex items-center justify-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5 text-accent-primary" />
              Manage All Appointments
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="Upcoming"
            value={stats?.upcoming ?? 0}
            icon={Calendar}
            tint="bg-brand-100 text-brand-600"
            sub={
              stats?.breakdown?.activeWalkInTickets
                ? `${stats.breakdown.upcomingAppointments} appt · ${stats.breakdown.activeWalkInTickets} in queue`
                : 'Active & future'
            }
            onClick={() => navigate('/my-appointments?filter=UPCOMING')}
          />
          <StatCard
            label="Completed"
            value={stats?.completed ?? 0}
            icon={CheckCircle2}
            tint="bg-emerald-100 text-emerald-700"
            sub="Finished visits"
            onClick={() => navigate('/customer/history')}
          />
          <StatCard
            label="Cancelled"
            value={stats?.cancelled ?? 0}
            icon={XCircle}
            tint="bg-rose-100 text-rose-600"
            sub="Cancelled or no-show"
            onClick={() => navigate('/customer/history')}
          />
          <StatCard
            label="Total Visits"
            value={stats?.totalVisits ?? 0}
            icon={LayoutDashboard}
            tint="bg-indigo-100 text-indigo-600"
            sub="Unique interactions"
          />
        </div>
      )}

      {/* Active token strip */}
      {hasActiveToken && (
        <Link
          to="/customer/my-queue"
          className="group flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 hover:border-emerald-300 transition"
        >
          <span className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center flex-shrink-0">
            <Ticket className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-text-primary">You have an active queue token</p>
            <p className="text-xs text-emerald-700 truncate">
              {activeQueue?.entry?.tokenNumber
                ? `Token ${activeQueue.entry.tokenNumber} · Track your live position`
                : 'Track your live position and estimated wait'}
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-emerald-700 ml-auto group-hover:translate-x-0.5 transition-transform" />
        </Link>
      )}

      {/* Upcoming appointments */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
            <Calendar className="w-4 h-4 text-accent-primary" /> Upcoming Appointments
          </h2>
          <Link to="/my-appointments" className="text-xs font-semibold text-brand-600 hover:text-brand-700 flex items-center gap-1">
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 animate-pulse" />
            ))}
          </div>
        ) : upcomingAppointments.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border-soft bg-bg-card p-10 text-center">
            <div className="w-14 h-14 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-7 h-7 text-brand-600" />
            </div>
            <h3 className="text-base font-bold text-text-primary">No upcoming appointments</h3>
            <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
              Book a slot at a verified organization to skip the physical queue entirely.
            </p>
            <Link
              to="/directory"
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-lg shadow-brand-600/25 transition"
            >
              Browse Directory <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingAppointments.slice(0, 4).map((appt) => (
              <Link
                key={appt._id}
                to="/my-appointments"
                className="group rounded-2xl bg-bg-card border border-border-default p-5 hover:border-brand-300 hover:shadow-elevated transition-all"
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-brand-100 border border-brand-200 flex items-center justify-center flex-shrink-0">
                      <Ticket className="w-5 h-5 text-brand-600" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-text-primary truncate">
                        {appt.serviceId?.name || 'Service'}
                      </p>
                      <p className="text-[11px] text-text-muted truncate">
                        {appt.organizationId?.name || 'Organization'}
                        {appt.branchId?.name ? ` · ${appt.branchId.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={appt.status} />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-accent-primary" />
                    {formatDate(appt.appointmentDate)}
                  </span>
                  {appt.timeSlot?.startTime && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-accent-primary" />
                      {appt.timeSlot.startTime}–{appt.timeSlot.endTime}
                    </span>
                  )}
                  {appt.queueEntryId?.tokenNumber && (
                    <span className="ml-auto font-mono font-bold text-brand-700">
                      #{appt.queueEntryId.tokenNumber}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Recent activity */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-indigo-600" /> Recent Activity
          </h2>
          <Link to="/customer/history" className="text-xs font-semibold text-brand-600 hover:text-brand-700 flex items-center gap-1">
            Full history <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="h-20 rounded-2xl bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 animate-pulse" />
        ) : recentAppointments.length === 0 ? (
          <div className="rounded-2xl border border-border-default bg-bg-card p-6 text-center text-xs text-text-muted">
            Your completed and cancelled visits will appear here.
          </div>
        ) : (
          <div className="rounded-2xl bg-bg-card border border-border-default overflow-hidden">
            <ul className="divide-y divide-border-default">
              {recentAppointments.slice(0, 5).map((appt) => (
                <li key={appt._id} className="flex items-center gap-3 px-5 py-3.5">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                      appt.status === 'COMPLETED'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-600'
                    }`}
                  >
                    {appt.status === 'COMPLETED' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {appt.serviceId?.name || 'Service'}
                    </p>
                    <p className="text-[11px] text-text-muted truncate">
                      {appt.organizationId?.name || 'Organization'}
                      {appt.appointmentDate ? ` · ${formatDate(appt.appointmentDate)}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={appt.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
