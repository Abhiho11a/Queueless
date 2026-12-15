import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { appointmentApi } from '../../api/appointment.api';
import { useAppointmentUpdates } from '../../hooks/useAppointmentUpdates';
import { getOperationalDateStr } from '../../utils/operationalDate';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  Clock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Ticket,
  ArrowRight,
  Building2,
  Search,
  XCircle,
  CalendarX,
  History,
} from 'lucide-react';

const FILTER_TABS = [
  { key: 'ALL', label: 'All Activity', icon: History },
  { key: 'UPCOMING', label: 'Upcoming', icon: Calendar },
  { key: 'PAST', label: 'Past', icon: History },
  { key: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
  { key: 'CANCELLED', label: 'Cancelled', icon: CalendarX },
];

export default function CustomerAppointmentsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filterParam = searchParams.get('filter')?.toUpperCase();
  const activeFilter =
    ['ALL', 'UPCOMING', 'PAST', 'COMPLETED', 'CANCELLED'].includes(filterParam)
      ? filterParam
      : 'ALL';
  const [searchQuery, setSearchQuery] = useState('');
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingInId, setCheckingInId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleFilterChange = (filterKey) => {
    setSearchParams(filterKey === 'ALL' ? {} : { filter: filterKey });
  };

  const fetchAppointments = useCallback(async () => {
    try {
      const res = await appointmentApi.getMyAppointments();
      setError(null);
      setAppointments(res.data || []);
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to load appointments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);
  useAppointmentUpdates(fetchAppointments);

  const handleCheckIn = async (appointmentId) => {
    try {
      setCheckingInId(appointmentId);
      setError(null);
      const res = await appointmentApi.checkInAppointment(appointmentId);
      const entryId = res.data?.queueEntry?._id || res.data?.queueEntry;
      if (entryId) {
        navigate(`/ticket/${entryId}`);
      } else {
        await fetchAppointments();
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Check-in failed');
    } finally {
      setCheckingInId(null);
    }
  };

  const handleCancel = async (appointmentId) => {
    if (!window.confirm('Are you sure you want to cancel this appointment reservation?')) {
      return;
    }
    try {
      setCancellingId(appointmentId);
      setError(null);
      await appointmentApi.cancelAppointment(appointmentId);
      await fetchAppointments();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to cancel appointment');
    } finally {
      setCancellingId(null);
    }
  };

  // Filtered appointments computation ("today" is branch-local — BUG-08)
  const filteredAppointments = useMemo(() => {
    return appointments.filter((appt) => {
      const branchToday = getOperationalDateStr(appt.branchId?.timezone);
      // Filter tab logic
      if (activeFilter === 'UPCOMING') {
        if (
          !['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'IN_QUEUE'].includes(appt.status)
          || appt.appointmentDate < branchToday
        )
          return false;
      } else if (activeFilter === 'PAST') {
        const isTerminal = ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appt.status);
        if (!isTerminal && appt.appointmentDate >= branchToday) return false;
      } else if (activeFilter === 'COMPLETED') {
        if (appt.status !== 'COMPLETED') return false;
      } else if (activeFilter === 'CANCELLED') {
        if (appt.status !== 'CANCELLED' && appt.status !== 'NO_SHOW') return false;
      }

      // Search query logic
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const serviceName = appt.serviceId?.name?.toLowerCase() || '';
        const orgName = appt.organizationId?.name?.toLowerCase() || '';
        const branchName = appt.branchId?.name?.toLowerCase() || '';
        const dateStr = appt.appointmentDate?.toLowerCase() || '';
        const code = appt.appointmentCode?.toLowerCase() || '';
        return (
          serviceName.includes(q) ||
          orgName.includes(q) ||
          branchName.includes(q) ||
          dateStr.includes(q) ||
          code.includes(q)
        );
      }

      return true;
    });
  }, [appointments, activeFilter, searchQuery]);

  // Counts for tabs
  const counts = useMemo(() => {
    return {
      ALL: appointments.length,
      UPCOMING: appointments.filter((a) =>
        ['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'IN_QUEUE'].includes(a.status)
        && a.appointmentDate >= getOperationalDateStr(a.branchId?.timezone)
      ).length,
      PAST: appointments.filter((a) =>
        ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status)
        || a.appointmentDate < getOperationalDateStr(a.branchId?.timezone)
      ).length,
      COMPLETED: appointments.filter((a) => a.status === 'COMPLETED').length,
      CANCELLED: appointments.filter((a) => a.status === 'CANCELLED' || a.status === 'NO_SHOW').length,
    };
  }, [appointments]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6 bg-bg-primary">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight flex items-center gap-2.5">
            My Appointments
          </h1>
          <p className="text-xs sm:text-sm text-text-muted mt-1">
            Check in on arrival to convert your appointment into an immediate priority queue ticket.
          </p>
        </div>

        <Link
          to="/directory"
          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-bg-card border border-border-default hover:border-accent-primary/50 text-text-primary text-xs font-semibold transition flex items-center gap-2 group"
        >
          <Building2 className="w-3.5 h-3.5 text-accent-primary group-hover:scale-110 transition-transform" />
          <span>Explore Services</span>
        </Link>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-bg-card/50 border border-border-default rounded-2xl p-2 sm:p-2.5">
        {/* Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {FILTER_TABS.map(({ key, label, icon: TabIcon }) => {
            const isActive = activeFilter === key;
            const count = counts[key] || 0;
            return (
              <button
                key={key}
                onClick={() => handleFilterChange(key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 flex items-center gap-2 whitespace-nowrap cursor-pointer ${isActive
                  ? 'text-accent-primary shadow-md shadow-accent-primary/30 font-bold'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'}
                }`}
              >
                <TabIcon className="w-3.5 h-3.5" />
                <span>{label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-bg-card text-text-muted'}
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search box */}
        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search appointments..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-bg-card/80 border border-border-default rounded-xl text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary/50 transition"
          />
        </div>
      </div>

      {/* Error notification */}
      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/20 text-danger flex items-center gap-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Content Section */}
      {loading ? (
        <div className="min-h-[300px] flex flex-col items-center justify-center p-12 bg-bg-card/30 border border-border-default rounded-3xl">
          <Loader2 className="w-8 h-8 text-accent-primary animate-spin mb-3" />
          <p className="text-xs text-text-muted font-medium">Loading your verified appointments...</p>
        </div>
      ) : filteredAppointments.length === 0 ? (
        <div className="text-center py-16 px-6 bg-bg-card/30 border border-border-default rounded-3xl">
          <div className="w-14 h-14 mx-auto rounded-3xl bg-bg-card border border-border-default/80 flex items-center justify-center mb-4">
            <Calendar className="w-7 h-7 text-text-muted" />
          </div>
          <h3 className="text-base font-bold text-text-primary mb-1.5">No matching appointments</h3>
          <p className="text-xs text-text-muted mb-6 max-w-sm mx-auto">
            {searchQuery
              ? 'Try a different search keyword or clear the search field.'
              : activeFilter === 'ALL'
                ? 'You do not have any registered appointment reservations yet.'
                : `There are currently no appointments in the ${activeFilter.toLowerCase()} status.`}
          </p>
          {searchQuery ? (
            <button
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold transition"
            >
              Clear Search
            </button>
          ) : (
            <Link
              to="/directory"
              className="px-5 py-2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/40 text-text-primary text-xs font-semibold transition inline-flex items-center gap-2 shadow-md shadow-accent-primary/20"
            >
              <span>Find Services & Schedule</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAppointments.map((appt) => {
            const isCheckedIn = appt.status === 'CHECKED_IN';
            const isBooked = appt.status === 'BOOKED';
            const isConfirmed = appt.status === 'CONFIRMED';
            const isInQueue = appt.status === 'IN_QUEUE';
            const isCompleted = appt.status === 'COMPLETED';
            const isCancelled = appt.status === 'CANCELLED' || appt.status === 'NO_SHOW';
            const canCancel = isBooked || isConfirmed;
            const startAt = new Date(`${appt.appointmentDate}T${appt.timeSlot?.startTime}:00Z`).getTime();
            const endAt = new Date(`${appt.appointmentDate}T${appt.timeSlot?.endTime}:00Z`).getTime();
            const checkInAvailable =
              isConfirmed && now >= startAt - 15 * 60 * 1000 && now <= endAt + 15 * 60 * 1000;

            const statusBadgeClass = isCheckedIn || isInQueue
              ? 'bg-success/10 text-success border-success/30'
              : isBooked || isConfirmed
                ? 'bg-accent-primary/10 text-accent-primary border-accent-primary/30'
                : isCompleted
                  ? 'bg-success/10 text-success border-success/30'
                  : 'bg-danger/10 text-danger border-danger/30';

            return (
              <article
                key={appt._id}
                className="bg-bg-card/60 hover:bg-bg-card border border-border-default hover:border-border-default rounded-3xl p-6 backdrop-blur flex flex-col justify-between transition-all duration-200 hover:shadow-md hover:shadow-bg-primary/30"
              >
                <div>
                  {/* Header: Service Name & Status Badge */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <span className="font-bold text-text-primary text-base block truncate">
                        {appt.serviceId?.name || 'Service Desk'}
                      </span>
                      <div className="flex items-center gap-1.5 text-text-muted mt-0.5 truncate">
                        <Building2 className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
                        <span className="truncate">{appt.organizationId?.name || 'Organization'}</span>
                        {appt.branchId?.name && (
                          <>
                            <span>&bull;</span>
                            <span className="truncate">{appt.branchId.name}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border flex-shrink-0 ${statusBadgeClass}`}
                    >
                      {appt.status}
                    </span>
                  </div>

                  {/* Metadata: Date & Time */}
                  <div className="bg-bg-card/60 border border-border-default/80 rounded-2xl p-3.5 mb-5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-text-muted">
                        <Calendar className="w-3.5 h-3.5 text-accent-primary" />
                        <span>Appointment Date</span>
                      </div>
                      <span className="font-mono font-semibold text-text-muted">{appt.appointmentDate}</span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-text-muted">
                        <Clock className="w-3.5 h-3.5 text-accent-primary" />
                        <span>Time Slot</span>
                      </div>
                      <span className="font-mono font-semibold text-text-muted">
                        {appt.timeSlot?.startTime} - {appt.timeSlot?.endTime}
                      </span>
                    </div>

                    {appt.appointmentCode && (
                      <div className="flex items-center justify-between text-xs border-t border-border-default/60 pt-2 mt-2">
                        <span className="text-text-muted text-[11px]">Confirmation Code</span>
                        <span className="font-mono font-bold text-brand-700">
                          {appt.appointmentCode}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Area */}
                <div className="space-y-2 pt-2 border-t border-border-default/60">
                  {canCancel && (
                    <div className="flex items-center gap-2">
                      {checkInAvailable && (
                        <button
                          onClick={() => handleCheckIn(appt._id)}
                          disabled={checkingInId === appt._id || cancellingId === appt._id}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/20 transition disabled:opacity-50 cursor-pointer"
                        >
                          {checkingInId === appt._id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Ticket className="w-4 h-4" />
                          )}
                          <span>Check-In &amp; Get Live Ticket</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleCancel(appt._id)}
                        disabled={cancellingId === appt._id || checkingInId === appt._id}
                        className="py-2.5 px-3 rounded-xl bg-bg-card hover:bg-danger/5 hover:text-danger text-text-muted text-xs font-semibold transition border border-border-default/80 hover:border-danger/30 disabled:opacity-50 cursor-pointer"
                        title="Cancel Reservation"
                      >
                        {cancellingId === appt._id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-danger" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  )}

                  {isConfirmed && !checkInAvailable && (
                    <p className="text-[11px] text-text-muted text-center">
                      Check-in opens 15 minutes before the appointment time.
                    </p>
                  )}

                  {(isCheckedIn || isInQueue) && appt.queueEntryId && (
                    <Link
                      to={`/ticket/${appt.queueEntryId}`}
                      className="w-full py-2.5 px-4 rounded-xl bg-accent-primary hover:bg-accent-primary/90 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/25 transition"
                    >
                      <Ticket className="w-4 h-4" />
                      <span>View Live Virtual Queue Ticket</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}

                  {isCompleted && (
                    <div className="w-full py-2 rounded-xl bg-success/10 border border-success/20 text-success/40 text-xs font-medium text-center flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Visit Completed Successfully</span>
                    </div>
                  )}

                  {isCancelled && (
                    <div className="w-full py-2 rounded-xl bg-danger/10 border border-danger/20 text-danger/40 text-xs font-medium text-center flex items-center justify-center gap-1.5">
                      <CalendarX className="w-3.5 h-3.5" />
                      <span>{appt.status === 'NO_SHOW' ? 'Marked as No-Show' : 'Appointment Cancelled'}</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}