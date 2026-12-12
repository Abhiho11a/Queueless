const { Appointment, APPOINTMENT_STATUS } = require('../models/Appointment');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
const Branch = require('../models/Branch');
const { AppError } = require('../utils/apiResponse');
const { getOperationalDateStr, normalizeTimeZone } = require('../utils/operationalTime');

const ACTIVE_BOOKING_STATUSES = [
  APPOINTMENT_STATUS.BOOKED,
  APPOINTMENT_STATUS.CONFIRMED,
  APPOINTMENT_STATUS.CHECKED_IN,
  APPOINTMENT_STATUS.IN_QUEUE,
];

const ACTIVE_TICKET_STATUSES = [
  QUEUE_ENTRY_STATUS.WAITING,
  QUEUE_ENTRY_STATUS.CALLED,
  QUEUE_ENTRY_STATUS.IN_SERVICE,
];

/**
 * "Upcoming" is judged against each appointment/ticket's branch-local
 * operational date (BUG-08), so a single UTC today string cannot be used
 * across branches. Resolve branch timezones once per call (cached by id).
 */
const makeBranchTodayResolver = async (branchIds) => {
  const uniqueIds = [...new Set((branchIds || []).filter(Boolean).map(String))];
  const timezoneByBranch = new Map();
  if (uniqueIds.length > 0) {
    const branches = await Branch.find({ _id: { $in: uniqueIds } }).select('timezone').lean();
    for (const branch of branches) {
      timezoneByBranch.set(String(branch._id), normalizeTimeZone(branch.timezone));
    }
  }
  const cache = new Map();
  return (branchId) => {
    const key = branchId ? String(branchId) : '';
    if (!cache.has(key)) {
      cache.set(key, getOperationalDateStr(timezoneByBranch.get(key) || 'UTC'));
    }
    return cache.get(key);
  };
};

const extractBranchId = (doc) => {
  const ref = doc && doc.branchId;
  if (!ref) return null;
  if (typeof ref === 'object' && ref._id) return ref._id;
  return ref;
};

/**
 * Get aggregated dashboard statistics for authenticated customer
 * Strictly scoped to customerId derived from req.user.id
 */
const getCustomerDashboardStats = async (customerId) => {
  // 1. Upcoming Appointments:
  // Active lifecycle states whose branch-local date is today or later.
  const upcomingCandidates = await Appointment.find({
    customerId,
    status: { $in: ACTIVE_BOOKING_STATUSES },
  }).select('branchId appointmentDate').lean();
  const resolveBranchToday = await makeBranchTodayResolver(upcomingCandidates.map(extractBranchId));
  const upcomingAppointmentsCount = upcomingCandidates.filter(
    (appt) => appt.appointmentDate >= resolveBranchToday(extractBranchId(appt))
  ).length;

  // Active standalone walk-in queue entries (not linked to an appointment)
  const activeWalkInCandidates = await QueueEntry.find({
    customerId,
    appointmentId: null,
    status: { $in: ACTIVE_TICKET_STATUSES },
  }).select('branchId date').lean();
  const resolveTicketBranchToday = await makeBranchTodayResolver(activeWalkInCandidates.map(extractBranchId));
  const activeWalkInTicketsCount = activeWalkInCandidates.filter(
    (entry) => entry.date >= resolveTicketBranchToday(extractBranchId(entry))
  ).length;

  const totalUpcoming = upcomingAppointmentsCount + activeWalkInTicketsCount;

  // 2. Completed:
  // Completed appointments + completed standalone walk-in entries (no double-counting)
  const completedAppointmentsCount = await Appointment.countDocuments({
    customerId,
    status: APPOINTMENT_STATUS.COMPLETED,
  });

  const completedWalkInTicketsCount = await QueueEntry.countDocuments({
    customerId,
    appointmentId: null,
    status: QUEUE_ENTRY_STATUS.COMPLETED,
  });

  const totalCompleted = completedAppointmentsCount + completedWalkInTicketsCount;

  // 3. Cancelled:
  // Cancelled appointments + cancelled standalone walk-in entries
  const cancelledAppointmentsCount = await Appointment.countDocuments({
    customerId,
    status: { $in: [APPOINTMENT_STATUS.CANCELLED, APPOINTMENT_STATUS.NO_SHOW] },
  });

  const cancelledWalkInTicketsCount = await QueueEntry.countDocuments({
    customerId,
    appointmentId: null,
    status: QUEUE_ENTRY_STATUS.CANCELLED,
  });

  const totalCancelled = cancelledAppointmentsCount + cancelledWalkInTicketsCount;

  // 4. Total Visits:
  // Canonical representation of all unique service interactions:
  // All appointments + standalone walk-in entries
  const allAppointmentsCount = await Appointment.countDocuments({ customerId });
  const allWalkInEntriesCount = await QueueEntry.countDocuments({ customerId, appointmentId: null });
  const totalVisits = allAppointmentsCount + allWalkInEntriesCount;

  return {
    upcoming: totalUpcoming,
    completed: totalCompleted,
    cancelled: totalCancelled,
    totalVisits,
    breakdown: {
      upcomingAppointments: upcomingAppointmentsCount,
      activeWalkInTickets: activeWalkInTicketsCount,
      completedAppointments: completedAppointmentsCount,
      completedWalkInTickets: completedWalkInTicketsCount,
      cancelledAppointments: cancelledAppointmentsCount,
      cancelledWalkInTickets: cancelledWalkInTicketsCount,
    },
  };
};

/**
 * Get upcoming appointments list for customer dashboard with full populated references
 */
const getUpcomingAppointments = async (customerId) => {
  const candidates = await Appointment.find({
    customerId,
    status: { $in: ACTIVE_BOOKING_STATUSES },
  })
    .populate('serviceId', 'name prefix estimatedDurationMin')
    .populate('organizationId', 'name slug')
    .populate('branchId', 'name address timezone')
    .populate('queueEntryId', 'tokenNumber status sequenceNumber')
    .sort({ appointmentDate: 1, 'timeSlot.startTime': 1 });

  const resolveBranchToday = await makeBranchTodayResolver(candidates.map(extractBranchId));
  return candidates.filter(
    (appt) => appt.appointmentDate >= resolveBranchToday(extractBranchId(appt))
  );
};

module.exports = {
  getCustomerDashboardStats,
  getUpcomingAppointments,
};
