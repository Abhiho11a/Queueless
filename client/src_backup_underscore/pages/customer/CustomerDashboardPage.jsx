import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  LayoutDashboard,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react';

function StatusBadge({ status }) {
  const map = {
    BOOKED: 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30',
    CONFIRMED: 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30',
    CHECKED_IN: 'bg-status-success/10 text-status-success border-status-success/20',
    IN_QUEUE: 'bg-status-success/10 text-status-success border-status-success/20',
    INACTIVE: 'bg-bg-card/50 text-text-muted border-border-default',
    SUSPENDED: 'bg-danger/10 text-danger/80 border-danger/30',
    ARCHIVED: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    PENDING: 'bg-warning/10 text-warning/80 border-warning/30',
    ACCEPTED: 'bg-status-success/10 text-status-success border-status-success/20',
    EXPIRED: 'bg-bg-card/50 text-text-muted border-border-default',
    REVOKED: 'bg-danger/10 text-danger/80 border-danger/30',
    ORGANIZATION_OWNER: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    ORGANIZATION_MANAGER: 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30',
    BRANCH_MANAGER: 'bg-teal-500/10 text-teal-600 border-teal-400/30',
    STAFF: 'bg-bg-card/50 text-text-muted border-border-default',
    ORG_WIDE: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    SELECTED_BRANCHES: 'bg-warning/10 text-warning/80 border-warning/30',
  };
  const cls = map[status] || 'bg-bg-card/50 text-text-muted border-border-default';
  return (
    <span
      className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cls} uppercase tracking-wide`}
    >
      {status || '—'}
    </span>
  );
}

function StatCard({ label, value, icon: Icon, tint, sub }) {
  return (
    <div className="bg-bg-card border border-border-default rounded-2xl p-5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${tint}`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-2xl font-extrabold text-text-primary">{value}</p>
      <p className="text-xs text-text-muted mt-0.5">{label}</p>
      {sub && <p className="text-[11px] text-text-muted mt-1">{sub}</p>}
    </div>
  );
}

export default function CustomerDashboardPage() {
  const { user } = useAuth();
  const { socket, joinRoom, leaveRoom } = useSocket();
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [upcomingAppointments, setUpcomingAppointments] = useState(null);
  const [recentAppointments, setRecentAppointments] = useState(null);
  const [activeQueue, setActiveQueue] = useState(null);
  const [orgMemberships, setOrgMemberships] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const upcomingRef = useRef(null);

  const fetchDashboardData = useCallback(async (isSilent = false) => {
    try {
      const [statsRes, upcomingRes, allApptRes, activeRes] = await Promise.all([
        customerApi.getDashboardStats(),
        customerApi.getUpcomingAppointments(),
        appointmentApi.getMyAppointments(),
        customerApi.getActiveQueue(),
      ]);

      setStats(statsRes.data);
      setUpcomingAppointments(upcomingRes.data || []);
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

      const all = allApptRes.data || [];
      const past = all.filter((a) => a.status === 'COMPLETED' || a.status === 'CANCELLED' || a.status === 'NO_SHOW');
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

    const handleStatsChanged = (payload) => {
      console.log('[CustomerDashboard] Real-time stats change received:', payload);
      fetchDashboardData(true);
    };

    const handleTicketUpdated = () => {
      fetchDashboardData(true);
    };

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

  const handleStatCardClick = (mode) => {
    if (mode === 'UPCOMING' && upcomingRef.current) {
      upcomingRef.current.scrollIntoView({ behavior: 'smooth' });
    } else if (mode === 'COMPLETED' || mode === 'CANCELLED' || mode === 'TOTAL') {
      const filterParam = mode === 'TOTAL' ? 'ALL' : mode;
      navigate(`/my-appointments?filter=${filterParam}`);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-8 bg-bg-primary">
      {/* Organization Management Banner */}
      {orgMemberships.length > 0 && (
        <div className="p-5 rounded-3xl bg-bg-card/60 border border-border-default flex flex-col sm:flex-row sm:flex-items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-bg-card/50 border border-border-default flex items-center justify-center flex-shrink-0">
              <Building2 className="w-5 h-5 text-accent-primary" />
            </div>
            <div>
              <p className="text-sm font-bold text-text-primary">
                Organization Workspace Available
              </p>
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
            onClick={() => navigate('/org-workspace')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-text-primary text-sm font-semibold transition flex-shrink-0"
          >
            Open Organization Workspace
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-5 rounded-3xl bg-danger/10 border border-danger/20 text-danger/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-danger flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-text-primary">Dashboard Synchronisation Error</p>
              <p className="text-xs text-danger/80">{error}</p>
            </div>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              setError(null);
              fetchDashboardData(false);
            }}
            className="px-4 py-2 rounded-xl bg-danger/20 hover:bg-danger/30 text-text-primary text-xs font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-danger/20"
          >
            Retry
          </button>
        </div>
      )}

      {/* Welcome Hero Card */}
      <div className="relative mt-8 rounded-3xl p-10 sm:p-12 overflow-hidden shadow-md">
        <div className="absolute top-0 right-0 w-80 h-80 bg-accent-primary/5 rounded-full blur-3xl pointer-events-none" />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-primary/10 border border-accent-primary/20 text-accent-primary/60 text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              Real-Time Verified Activity
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-text-primary mb-2">
              Welcome back, {user?.name?.split(' ')[0] || 'Customer'}!
            </h2>
            <p className="text-sm text-text-muted leading-relaxed max-w-md">
              Your QueueLess customer dashboard automatically tracks all your appointments and live virtual queue visits.
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-3">
            {activeQueue?.entry ? (
              <Link
                to="/customer/my-queue"
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-status-success/60 text-status-success/80 hover:text-status-success text-xs font-bold shadow-md shadow-status-success/20 transition flex items-center gap-2 hover:-translate-y-0.5"
              >
                <Ticket className="w-4 h-4" />
                View My Active Token
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <Link
                to="/directory"
                className="px-5 py-3 rounded-2xl bg-accent-primary/20 hover:bg-accent-primary/40 text-text-primary text-xs font-bold shadow-md shadow-accent-primary/20 transition flex items-center gap-2 hover:-translate-y-0.5"
              >
                <Ticket className="w-4 h-4" />
                Join a Virtual Queue
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              to="/my-appointments"
              className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition flex items-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5" />
              Manage All Appointments
            </Link>
          </div>
        </div>
      </div>

      <div className="relative mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Upcoming" value={stats?.upcoming ?? 0} icon={Calendar} tint="text-accent-primary" subtext={stats?.breakdown?.activeWalkInTickets ? `${stats.breakdown.upcomingAppointments} appt · ${stats.breakdown.activeWalkInTickets} in queue` : 'Active & Future'} />
        <StatCard label="Completed" value={stats?.completed ?? 0} icon={CheckCircle2} tint="text-status-success" subtext="Finished visits" />
        <StatCard label="Total Visits" value={stats?.totalVisits ?? 0} icon={LayoutDashboard} subtext={stats?.totalVisits !== undefined ? 'Unique interactions' : undefined} />
      </div>
    </div>
  );
}