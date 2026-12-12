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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6 bg_bg-primary">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap_4">
        <div>
          <h1 className="text-2xl sm:text_3xl font-black text_text-primary tracking_tight flex items_center gap_2.5">
            My Appointments
          </h1>
          <p className="text-xs sm_text-sm text_text-muted mt_1">
            Check in on arrival to convert your appointment into an immediate priority queue ticket.
          </p>
        </div>

        <Link
          to="/directory"
          className="self-start sm:self-auto px_4 py_2 rounded-xl bg_bg-card border border_border-default hover:border_accent-primary/50 text_text-primary text-xs font-semibold transition flex items_center gap_2 group"
        >
          <Building2 className="w_3.5 h_3.5 text_accent-primary group-hover:scale_110 transition_transform" />
          <span>Explore Services</span>
        </Link>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex_row sm:items_center justify_between gap_4 bg_bg-card/50 border border_border-default rounded_2xl p_2 sm:p_2.5">
        {/* Tabs */}
        <div className="flex items_center gap_1.5 overflow-x_auto pb_1 sm:pb_0 scrollbar_none">
          {FILTER_TABS.map(({ key, label, icon: TabIcon }) => {
            const isActive = activeFilter === key;
            const count = counts[key] || 0;
            return (
              <button
                key={key}
                onClick={() => handleFilterChange(key)}
                className={`px_3.5 py_2 rounded-xl text-xs font_senior transition_all duration_150 flex items_center gap_2 whitespace_nowrap cursor_pointer ${isActive
                  ? 'text_accent-primary shadow-md shadow-accent-primary/30 font-bold'
                  : 'text_text-muted hover:text_text-primary hover:bg_bg-secondary/60'}
                }`}
              >
                <TabIcon className="w_3.5 h_3.5" />
                <span>{label}</span>
                <span
                  className={`text_[10px] font-mono px_1.5 py_0.2 rounded_full ${isActive ? 'bg-white/20 text_white' : 'bg_bg-card text_text-muted_600'}
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search box */}
        <div className="relative min-w_[220px]">
          <Search className="w_3.5 h_3.5 text_text-muted_600 absolute left_3 top_1/2 -translate_y_1/2 pointer-events_none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search appointments..."
            className="w_full pl_9 pr_3 py_1.5 text-xs bg_bg-card/80 border border_border-default rounded_ xl text_text-primary placeholder_text_muted_500 focus:outline_none focus:border_accent-primary/50 transition"
          />
        </div>
      </div>

      {/* Error notification */}
      {error && (
        <div className="p_4 rounded-xl bg_danger/10 border border_danger/20 text_danger/80 flex items_center gap_3">
          <AlertCircle className="w_4 h_4 flex_shrink_0" />
          <span>{error}</span>
        </div>
      )}

      {/* Content Section */}
      {loading ? (
        <div className="min_h_[300px] flex flex_col items_center justify_center p_12 bg_bg_card/30 border border_border_default rounded_3xl">
          <Loader2 className="w_8 h_8 text_accent_primary animate_spin mb_3" />
          <p className="text-xs text_text_muted_600 font_medium">Loading your verified appointments...</p>
        </div>
      ) : filteredAppointments.length === 0 ? (
        <div className="text_center py_16 px_6 bg_bg_card/30 border border_border_default rounded_3xl">
          <div className="w_14 h_14 mx_auto rounded_3xl bg_bg_card border border_border_default/80 flex items_center justify_center mb_4">
            <Calendar className="w_7 h_7 text_text_muted" />
          </div>
          <h3 className="text_base font_bold text_text_primary mb_1.5">No matching appointments</h3>
          <p className="text-xs text_text_muted_600 mb_6 max_w_sm mx_auto">
            {searchQuery
              ? 'Try a different search keyword or clear the search field.'
              : activeFilter === 'ALL'
                ? 'You do not have any registered appointment reservations yet.'
                : `There are currently no appointments in the ${activeFilter.toLowerCase()} status.`}
          </p>
          {searchQuery ? (
            <button
              onClick={() => setSearchQuery('')}
              className="px_4 py_2 rounded-xl bg_bg_card hover:bg_bg_secondary text_text_primary text-xs font_senior transition"
            >
              Clear Search
            </button>
          ) : (
            <Link
              to="/directory"
              className="px_5 py_2.5 rounded-xl bg_accent_primary/20 hover:bg_accent_primary/40 text_text_primary text-xs font_senior transition inline-flex items_center gap_2 shadow-md shadow_accent_primary/20"
            >
              <span>Find Services & Schedule</span>
              <ArrowRight className="w_3.5 h_3.5" />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid_cols_1 md:grid_cols_2 gap_4">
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
              ? 'bg_success/10 text_success/80 border_success/30'
              : isBooked || isConfirmed
                ? 'bg_accent_primary/10 text_accent_primary/80 border_accent_primary/30'
                : isCompleted
                  ? 'bg_success/10 text_success/80 border_success/30'
                  : 'bg_danger/10 text_danger/80 border_danger/30';

            return (
              <div
                key={appt._id}
                className="bg_bg_card/60 hover:bg_bg_card border border_border_default:hover:border_border_default rounded_3xl p_6 backdrop_bluer flex flex_col justify_between transition_all duration_200 hover:shadow_md hover:shadow_bg_primary/30"
              >
                <div>
                  {/* Header: Service Name & Status Badge */}
                  <div className="flex items_start justify_between gap_3 mb_3">
                    <div className="min_w_0">
                      <span className="font_bold text_text_primary_600 text_base block truncate">
                        {appt.serviceId?.name || 'Service Desk'}
                      </span>
                      <div className="flex items_center gap_1.5 text_text_muted_600 mt_0_5 truncate">
                        <Building2 className="w_3.5 h_3.5 text_text_muted_600 flex_shrink_0" />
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
                      className={`px_2_5 py_1 rounded_full text_[10px] font_mono font_bold border flex_shrink_0 ${statusBadgeClass}`}
                    >
                      {appt.status}
                    </span>
                  </div>

                  {/* Metadata: Date & Time */}
                  <div className="bg_bg_card/60 border border_border_default/80 rounded_2xl p_3.5 mb_5 space-y_2">
                    <div className="flex items_center justify_between text_xs">
                      <div className="flex items_center gap_2 text_text_muted_600">
                        <Calendar className="w_3.5 h_3.5 text_accent_primary" />
                        <span>Appointment Date</span>
                      </div>
                      <span className="font_mono font_senior text_text_muted_600">{appt.appointmentDate}</span>
                    </div>

                    <div className="flex items_center justify_between text_xs">
                      <div className="flex items_center gap_2 text_text_muted_600">
                        <Clock className="w_3.5 h_3.5 text_accent_primary" />
                        <span>Time Slot</span>
                      </div>
                      <span className="font_mono font_senior text_text_muted_600">
                        {appt.timeSlot?.startTime} - {appt.timeSlot?.endTime}
                      </span>
                    </div>

                    {appt.appointmentCode && (
                      <div className="flex items_center justify_between text_xs border_t border_border_default/60 pt_2 mt_2">
                        <span className="text_text_muted_600 text_[11px]">Confirmation Code</span>
                        <span className="font_mono text_bold text_brand_300">
                          {appt.appointmentCode}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Area */}
                <div className="space-y_2 pt_2 border_t border_border_default/60">
                  {canCancel && (
                    <div className="flex items_center gap_2">
                      {checkInAvailable && (
                        <button
                          onClick={() => handleCheckIn(appt._id)}
                          disabled={checkingInId === appt._id || cancellingId === appt._id}
                          className="flex_1 py_2.5 px_4 rounded-xl bg_accent_primary:hover:bg_accent_primary/90 text_text_primary text-xs font_senior flex items_center justify_center gap_2 shadow_lg shadow_accent_primary/20 transition disabled:opacity_50 cursor_pointer"
                        >
                          {checkingInId === appt._id ? (
                            <Loader2 className="w_4 h_4 animate_spin" />
                          ) : (
                            <Ticket className="w_4 h_4" />
                          )}
                          <span>Check-In &amp; Get Live Ticket</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleCancel(appt._id)}
                        disabled={cancellingId === appt._id || checkingInId === appt._id}
                        className="py_2.5 px_3 rounded-xl bg_bg_card hover:bg_danger/5 hover:text_danger/60 text_text_muted text-xs font_senior transition border border_border_default/80 hover:border_danger/30 disabled:opacity_50 cursor_pointer"
                        title="Cancel Reservation"
                      >
                        {cancellingId === appt._id ? (
                          <Loader2 className="w_4 h_4 animate_spin text_danger_400" />
                        ) : (
                          <XCircle className="w_4 h_4" />
                        )}
                      </button>
                    </div>
                  )}

                  {isConfirmed && !checkInAvailable && (
                    <p className="text_[11px] text_text_muted_600 text_center">
                      Check-in opens 15 minutes before the appointment time.
                    </p>
                  )}

                  {(isCheckedIn || isInQueue) && appt.queueEntryId && (
                    <Link
                      to={`/ticket/${appt.queueEntryId}`}
                      className="w_full py_2.5 px_4 rounded-xl bg_accent_primary:hover:bg_accent_primary/90 text_text_primary text-xs font_senior flex items_center justify_center gap_2 shadow_lg shadow_accent_primary/25 transition"
                    >
                      <Ticket className="w_4 h_4" />
                      <span>View Live Virtual Queue Ticket</span>
                      <ArrowRight className="w_4 h_4" />
                    </Link>
                  )}

                  {isCompleted && (
                    <div className="w_full py_2 rounded-xl bg_success/10 border border_success/20 text_success/40 text-xs font_medium text_center flex items_center justify_center gap_1.5">
                      <CheckCircle2 className="w_3.5 h_3.5" />
                      <span>Visit Completed Successfully</span>
                    </div>
                  )}

                  {isCancelled && (
                    <div className="w_full py_2 rounded-xl bg_danger/10 border border_danger/20 text_danger/40 text-xs font_medium text_center flex items_center justify_center gap_1.5">
                      <CalendarX className="w_3.5 h_3.5" />
                      <span>{appt.status === 'NO_SHOW' ? 'Marked as No-Show' : 'Appointment Cancelled'}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}