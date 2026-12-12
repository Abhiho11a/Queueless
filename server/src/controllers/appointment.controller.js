const appointmentService = require('../services/appointment.service');
const { Appointment } = require('../models/Appointment');
const Branch = require('../models/Branch');
const { ApiResponse, AppError } = require('../utils/apiResponse');
const { getOperationalDateStr, normalizeTimeZone } = require('../utils/operationalTime');

/**
 * GET /api/appointments/slots
 * Compute available time slots for a service on a given date
 */
const getSlots = async (req, res, next) => {
  try {
    const { serviceId, date } = req.query;
    const result = await appointmentService.getAvailableSlots(serviceId, date);
    return ApiResponse.success(res, 200, 'Available slots computed', result);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/appointments/book
 * Customer books an appointment
 */
const book = async (req, res, next) => {
  try {
    const { serviceId, appointmentDate, startTime, endTime, customerName, customerPhone, notes } = req.body;
    const customerId = req.user.id;

    const appointment = await appointmentService.bookAppointment({
      customerId,
      serviceId,
      appointmentDate,
      startTime,
      endTime,
      customerName,
      customerPhone,
      notes,
    });

    return ApiResponse.created(res, 'Appointment reserved successfully', appointment);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/appointments/:id/check-in
 * Check-in appointment to convert into priority queue ticket
 */
const checkIn = async (req, res, next) => {
  try {
    const result = await appointmentService.checkInAppointment(req.params.id, req.user);
    return ApiResponse.success(res, 200, 'Checked-in to queue successfully', result);
  } catch (err) {
    next(err);
  }
};

const staffCheckIn = async (req, res, next) => {
  try {
    const result = await appointmentService.checkInAppointment(req.params.id, req.user, req.scope);
    return ApiResponse.success(res, 200, 'Appointment customer added to the queue', result);
  } catch (err) {
    next(err);
  }
};

const confirm = async (req, res, next) => {
  try {
    const appointment = await appointmentService.confirmAppointment(req.params.id, req.scope);
    return ApiResponse.success(res, 200, 'Appointment confirmed', appointment);
  } catch (err) {
    next(err);
  }
};

const noShow = async (req, res, next) => {
  try {
    const appointment = await appointmentService.markNoShow(req.params.id, req.scope);
    return ApiResponse.success(res, 200, 'Appointment marked as no-show', appointment);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/appointments/my
 * List current customer's appointments
 */
const getMyAppointments = async (req, res, next) => {
  try {
    const appointments = await appointmentService.getCustomerAppointments(req.user.id);
    return ApiResponse.success(res, 200, 'Your appointments retrieved', appointments);
  } catch (err) {
    next(err);
  }
};

const getMyAppointment = async (req, res, next) => {
  try {
    const appointment = await appointmentService.getCustomerAppointment(req.params.id, req.user.id);
    return ApiResponse.success(res, 200, 'Appointment details retrieved', appointment);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/appointments/:id/cancel
 * Cancel customer appointment
 */
const cancel = async (req, res, next) => {
  try {
    const appointment = await appointmentService.cancelAppointment(req.params.id, req.user.id);
    return ApiResponse.success(res, 200, 'Appointment cancelled successfully', appointment);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/appointments/desk
 * Branch/service-scoped appointment list for staff/branch managers. Only
 * appointments for authorized branches/services are returned; cross-branch or
 * cross-service leakage is rejected. Scope is enforced here (fail closed).
 */
const listDeskAppointments = async (req, res, next) => {
  try {
    if (!req.scope || !req.membership) {
      throw new AppError('An active organization membership is required.', 403);
    }

    const { serviceId, status, branchId } = req.query;
    const organizationId = String(req.membership.organizationId);

    // Default desk date is branch-local (BUG-08): a single branch (query or
    // the member's only scoped branch) uses its timezone; wider scopes cover
    // every scoped branch's operational "today".
    let dateFilter;
    if (req.query.date) {
      dateFilter = req.query.date;
    } else if (branchId) {
      const branch = await Branch.findById(branchId).select('timezone').lean();
      dateFilter = getOperationalDateStr(normalizeTimeZone(branch && branch.timezone));
    } else if (!req.scope.orgWide && (req.scope.branches || []).length === 1) {
      const branch = await Branch.findById(req.scope.branches[0]).select('timezone').lean();
      dateFilter = getOperationalDateStr(normalizeTimeZone(branch && branch.timezone));
    } else {
      const scopedBranches = req.scope.orgWide
        ? await Branch.find({ organizationId }).select('timezone').lean()
        : (req.scope.branches || []).length
          ? await Branch.find({ _id: { $in: req.scope.branches } }).select('timezone').lean()
          : [];
      const dates = [...new Set((scopedBranches.length ? scopedBranches : [{}]).map((b) => getOperationalDateStr(normalizeTimeZone(b && b.timezone))))];
      dateFilter = dates.length === 1 ? dates[0] : { $in: dates };
    }

    const query = { organizationId, appointmentDate: dateFilter };
    if (status) query.status = status;

    if (serviceId) {
      if (
        !req.scope.orgWide &&
        req.scope.services.length > 0 &&
        !req.scope.services.includes(String(serviceId))
      ) {
        throw new AppError('You do not have access to this service.', 403);
      }
      query.serviceId = serviceId;
    }

    if (branchId) {
      if (!req.scope.orgWide && !(req.scope.branches || []).includes(String(branchId))) {
        throw new AppError('You do not have access to this branch.', 403);
      }
      query.branchId = branchId;
    }

    if (!req.scope.orgWide) {
      const branchScope = req.scope.branches || [];
      if (branchScope.length === 0) {
        return ApiResponse.success(res, 200, 'Desk appointments retrieved', []);
      }
      query.branchId = { $in: branchScope };
    }

    const appointments = await Appointment.find(query)
      .populate('serviceId', 'name prefix estimatedDurationMin')
      .populate('branchId', 'name')
      .populate('queueEntryId', 'tokenNumber status assignedCounterId')
      .sort({ 'timeSlot.startTime': 1 })
      .lean();

    return ApiResponse.success(res, 200, 'Desk appointments retrieved', appointments);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getSlots,
  book,
  checkIn,
  staffCheckIn,
  confirm,
  noShow,
  cancel,
  getMyAppointments,
  getMyAppointment,
  listDeskAppointments,
};
