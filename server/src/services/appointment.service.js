const mongoose = require('mongoose');
const { Appointment, APPOINTMENT_STATUS } = require('../models/Appointment');
const SlotReservation = require('../models/SlotReservation');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
const Service = require('../models/Service');
const Branch = require('../models/Branch');
const { Organization } = require('../models/Organization');
const queueService = require('./queue.service');
const { AppError } = require('../utils/apiResponse');
const { emitAppointmentEvent } = require('../sockets/appointmentEvents');
const {
  getOperationalDateStr,
  zonedTimeToUtcMs,
  getBranchTimeZone,
} = require('../utils/operationalTime');

const ACTIVE_APPOINTMENT_STATUSES = [
  APPOINTMENT_STATUS.BOOKED,
  APPOINTMENT_STATUS.CONFIRMED,
  APPOINTMENT_STATUS.CHECKED_IN,
  APPOINTMENT_STATUS.IN_QUEUE,
];
const CHECK_IN_EARLY_WINDOW_MINUTES = 15;
const NO_SHOW_GRACE_MINUTES = 15;

const parseDate = (dateStr) => {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new AppError('Appointment date must be a valid YYYY-MM-DD date.', 400);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== dateStr) {
    throw new AppError('Appointment date is not a valid calendar date.', 400);
  }
  return date;
};

const parseTime = (timeStr) => {
  if (typeof timeStr !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr)) {
    throw new AppError('Appointment time must be a valid 24-hour HH:mm value.', 400);
  }
  const [hour, minute] = timeStr.split(':').map(Number);
  return hour * 60 + minute;
};

const dateTimeMs = (dateStr, timeStr, timeZone = 'UTC') => {
  // Slot/check-in wall times are branch-local; interpret them in the
  // branch's operational timezone, not UTC (BUG-08).
  parseDate(dateStr);
  parseTime(timeStr);
  return zonedTimeToUtcMs(dateStr, timeStr, timeZone);
};

const dayDifference = (from, to) => {
  const fromDate = parseDate(from);
  const toDate = parseDate(to);
  return Math.floor((toDate.getTime() - fromDate.getTime()) / 86400000);
};

const getServiceContext = async (serviceId) => {
  const service = await Service.findById(serviceId);
  if (!service) throw new AppError('Service not found.', 404);

  const [branch, organization] = await Promise.all([
    Branch.findOne({ _id: service.branchId, organizationId: service.organizationId }),
    Organization.findById(service.organizationId).select('status settings'),
  ]);
  if (!branch || !organization) throw new AppError('Service location is unavailable.', 404);
  return { service, branch, organization };
};

const assertBookableDate = ({ appointmentDate, service, organization, branch }) => {
  const requestedDate = parseDate(appointmentDate);
  const today = getOperationalDateStr(branch ? branch.timezone : 'UTC');
  const daysAhead = dayDifference(today, appointmentDate);
  const maximumDays = Number(organization.settings?.maxAdvanceBookingDays ?? 7);
  if (daysAhead < 0) {
    throw new AppError('Appointments cannot be booked for a past date.', 409);
  }
  if (daysAhead > maximumDays) {
    throw new AppError(`Appointments may be booked up to ${maximumDays} days in advance.`, 409);
  }
  if (organization.status !== 'ACTIVE' || organization.settings?.allowAppointments === false) {
    throw new AppError('This organization is not accepting appointments.', 409);
  }
  if (service.status !== 'ACTIVE' || service.allowAppointments === false) {
    throw new AppError('This service is not accepting appointments.', 409);
  }
  return requestedDate;
};

const reserveSlot = async ({
  serviceId,
  appointmentDate,
  startTime,
  capacity,
  minimumReserved = 0,
  appointmentId = null,
}) => {
  const maxCapacity = Math.max(1, Math.floor(Number(capacity) || 1));
  const key = { serviceId, appointmentDate, startTime };
  if (minimumReserved > 0) {
    try {
      await SlotReservation.create({
        ...key,
        capacity: maxCapacity,
        reserved: minimumReserved,
      });
    } catch (err) {
      if (!err || err.code !== 11000) throw err;
    }
    await SlotReservation.updateOne(
      key,
      { $max: { reserved: minimumReserved }, $set: { capacity: maxCapacity } }
    );
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let updated;
    const update = {
      $inc: { reserved: 1 },
      $set: { capacity: maxCapacity },
    };
    if (appointmentId) update.$addToSet = { appointmentIds: appointmentId };
    try {
      updated = await SlotReservation.findOneAndUpdate(
        {
          serviceId,
          appointmentDate,
          startTime,
          reserved: { $lt: maxCapacity },
        },
        update,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (err) {
      if (err && err.code === 11000) continue;
      throw err;
    }

    if (updated && updated.reserved <= maxCapacity) return updated;
  }
  throw new AppError('This time slot is no longer available. Please select another slot.', 409);
};

const releaseSlot = async ({ serviceId, appointmentDate, startTime, appointmentId = null }) => {
  if (!serviceId || !appointmentDate || !startTime) return;
  const filter = { serviceId, appointmentDate, startTime, reserved: { $gt: 0 } };
  const update = { $inc: { reserved: -1 } };
  if (appointmentId) {
    filter.appointmentIds = appointmentId;
    update.$pull = { appointmentIds: appointmentId };
  }
  await SlotReservation.findOneAndUpdate(
    filter,
    update
  );
};

const getAvailableSlots = async (serviceId, targetDateStr = null) => {
  const { service, branch, organization } = await getServiceContext(serviceId);
  if (!targetDateStr) {
    targetDateStr = getOperationalDateStr(branch.timezone);
  }
  const targetDate = parseDate(targetDateStr);
  const currentDate = getOperationalDateStr(branch.timezone);
  const daysAhead = dayDifference(currentDate, targetDateStr);
  const maximumDays = Number(organization.settings?.maxAdvanceBookingDays ?? 7);
  const acceptingAppointments =
    organization.status === 'ACTIVE' &&
    organization.settings?.allowAppointments !== false &&
    service.status === 'ACTIVE' &&
    service.allowAppointments !== false &&
    branch.status === 'ACTIVE';

  if (!acceptingAppointments) {
    return { serviceId, appointmentDate: targetDateStr, isOpen: false, slots: [], message: 'Appointments are unavailable.' };
  }
  if (daysAhead < 0 || daysAhead > maximumDays) {
    return {
      serviceId,
      appointmentDate: targetDateStr,
      isOpen: false,
      slots: [],
      message: daysAhead < 0 ? 'Appointments cannot be booked for a past date.' : 'Date is outside the advance booking window.',
    };
  }

  const operatingDay = branch.operatingHours.find((hours) => hours.dayOfWeek === targetDate.getUTCDay());
  if (!operatingDay || !operatingDay.isOpen) {
    return { serviceId, appointmentDate: targetDateStr, slots: [], isOpen: false, message: 'Branch is closed on this day.' };
  }

  const openingMinutes = parseTime(operatingDay.openTime);
  const closingMinutes = parseTime(operatingDay.closeTime);
  const duration = Number(service.estimatedDurationMin);
  const buffer = Number(service.bufferTimeMin || 0);
  const slotInterval = duration + buffer;
  const capacity = Math.max(1, Math.floor(Number(service.slotCapacity) || 1));
  const [appointments, initialReservations] = await Promise.all([
    Appointment.find({
      serviceId,
      appointmentDate: targetDateStr,
      status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    }).select('timeSlot.startTime'),
    SlotReservation.find({ serviceId, appointmentDate: targetDateStr }).select('startTime reserved appointmentIds'),
  ]);
  const trackedIds = [...new Set(initialReservations.flatMap(({ appointmentIds = [] }) =>
    appointmentIds.map(String)
  ))];
  if (trackedIds.length > 0) {
    const trackedAppointments = await Appointment.find({ _id: { $in: trackedIds } })
      .select('_id status')
      .lean();
    const statusById = new Map(trackedAppointments.map(({ _id, status }) => [String(_id), status]));
    for (const reservation of initialReservations) {
      for (const appointmentId of reservation.appointmentIds || []) {
        const status = statusById.get(String(appointmentId));
        if (status && !ACTIVE_APPOINTMENT_STATUSES.includes(status)) {
          await releaseSlot({
            serviceId,
            appointmentDate: targetDateStr,
            startTime: reservation.startTime,
            appointmentId,
          });
        }
      }
    }
  }
  const reservations = trackedIds.length > 0
    ? await SlotReservation.find({ serviceId, appointmentDate: targetDateStr }).select('startTime reserved')
    : initialReservations;

  const appointmentCounts = new Map();
  appointments.forEach(({ timeSlot }) => {
    appointmentCounts.set(timeSlot.startTime, (appointmentCounts.get(timeSlot.startTime) || 0) + 1);
  });
  const reservationCounts = new Map(reservations.map(({ startTime, reserved }) => [startTime, reserved]));
  const minimumStartTime = Date.now() + Number(service.minBookingLeadTimeMin || 0) * 60000;
  const slots = [];

  for (let current = openingMinutes; current + duration <= closingMinutes; current += slotInterval) {
    const startTime = `${String(Math.floor(current / 60)).padStart(2, '0')}:${String(current % 60).padStart(2, '0')}`;
    const endMinutes = current + duration;
    const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
    const bookedCount = appointmentCounts.get(startTime) || 0;
    const reservedCount = reservationCounts.get(startTime) || 0;
    const usedCapacity = Math.max(bookedCount, reservedCount);
    const startsAt = dateTimeMs(targetDateStr, startTime, branch.timezone);

    slots.push({
      startTime,
      endTime,
      isAvailable: usedCapacity < capacity && startsAt >= minimumStartTime,
    });
  }

  return { serviceId, appointmentDate: targetDateStr, isOpen: true, slots };
};

const bookAppointment = async ({
  customerId,
  serviceId,
  appointmentDate,
  startTime,
  endTime,
  customerName,
  customerPhone,
  notes,
}) => {
  const { service, branch, organization } = await getServiceContext(serviceId);
  if (branch.status !== 'ACTIVE') throw new AppError('This branch is not accepting appointments.', 409);
  assertBookableDate({ appointmentDate, service, organization, branch });
  const requestedStart = parseTime(startTime);
  const requestedEnd = parseTime(endTime);
  if (requestedEnd <= requestedStart) throw new AppError('Appointment end time must follow its start time.', 400);

  const availability = await getAvailableSlots(serviceId, appointmentDate);
  const slot = availability.slots.find((candidate) => candidate.startTime === startTime);
  if (!slot || slot.endTime !== endTime || !slot.isAvailable) {
    throw new AppError('This appointment slot is unavailable. Please choose another time.', 409);
  }

  const appointmentId = new mongoose.Types.ObjectId();
  await reserveSlot({
    serviceId,
    appointmentDate,
    startTime,
    capacity: service.slotCapacity,
    appointmentId,
    minimumReserved: await Appointment.countDocuments({
      serviceId,
      appointmentDate,
      'timeSlot.startTime': startTime,
      status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    }),
  });

  let appointment;
  try {
    appointment = await Appointment.create({
      _id: appointmentId,
      organizationId: service.organizationId,
      branchId: service.branchId,
      serviceId,
      customerId,
      customerName,
      customerPhone,
      appointmentDate,
      timeSlot: { startTime, endTime },
      bookingKey: [serviceId, appointmentDate, startTime, customerId].join('|'),
      capacityReservationTracked: true,
      notes: notes || '',
      status: APPOINTMENT_STATUS.BOOKED,
    });
  } catch (err) {
    await releaseSlot({ serviceId, appointmentDate, startTime, appointmentId });
    if (err && err.code === 11000) {
      throw new AppError('You already have an active booking for this appointment slot.', 409);
    }
    throw err;
  }

  emitAppointmentEvent(appointment, 'booked');
  return appointment;
};

const isInStaffScope = (appointment, scope) => {
  if (!scope) return false;
  // Platform support operates across tenants (BUG-18).
  if (scope.platform) return true;
  if (String(scope.organizationId || '') !== String(appointment.organizationId)) return false;
  if (scope.orgWide) return true;
  const branches = (scope.branches || []).map(String);
  const services = (scope.services || []).map(String);
  return branches.includes(String(appointment.branchId)) &&
    (services.length === 0 || services.includes(String(appointment.serviceId)));
};

const findStaffAppointment = async (appointmentId, scope) => {
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw new AppError('Appointment not found.', 404);
  if (!isInStaffScope(appointment, scope)) {
    throw new AppError('You do not have access to this appointment.', 403);
  }
  return appointment;
};

const confirmAppointment = async (appointmentId, scope) => {
  const appointment = await findStaffAppointment(appointmentId, scope);
  if (appointment.status === APPOINTMENT_STATUS.CONFIRMED) return appointment;
  if (appointment.status !== APPOINTMENT_STATUS.BOOKED) {
    throw new AppError(`Cannot confirm an appointment with status '${appointment.status}'.`, 409);
  }

  const updated = await Appointment.findOneAndUpdate(
    { _id: appointmentId, status: APPOINTMENT_STATUS.BOOKED },
    { $set: { status: APPOINTMENT_STATUS.CONFIRMED } },
    { new: true }
  );
  if (!updated) throw new AppError('Appointment was changed by another request.', 409);
  emitAppointmentEvent(updated, 'status_changed');
  return updated;
};

const checkInAppointment = async (appointmentId, actor, scope = null) => {
  const actorId = String(actor?.id || actor?._id || '');
  const isCustomer = actor?.role === 'CUSTOMER';
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw new AppError('Appointment not found.', 404);
  if (isCustomer && String(appointment.customerId) !== actorId) {
    throw new AppError('Appointment not found.', 404);
  }
  if (!isCustomer && !isInStaffScope(appointment, scope)) {
    throw new AppError('You do not have access to this appointment.', 403);
  }

  if (appointment.status === APPOINTMENT_STATUS.IN_QUEUE && appointment.queueEntryId) {
    const existing = await QueueEntry.findById(appointment.queueEntryId);
    if (existing) return { appointment, queueEntry: existing };
  }
  if (![APPOINTMENT_STATUS.CONFIRMED, APPOINTMENT_STATUS.CHECKED_IN].includes(appointment.status)) {
    throw new AppError(`Appointment cannot be checked in from status '${appointment.status}'.`, 409);
  }

  const recoveringCheckIn = appointment.status === APPOINTMENT_STATUS.CHECKED_IN;
  if (!recoveringCheckIn) {
    const branchTimeZone = await getBranchTimeZone(appointment.branchId);
    const startsAt = dateTimeMs(appointment.appointmentDate, appointment.timeSlot.startTime, branchTimeZone);
    const endsAt = dateTimeMs(appointment.appointmentDate, appointment.timeSlot.endTime, branchTimeZone);
    const now = Date.now();
    if (now < startsAt - CHECK_IN_EARLY_WINDOW_MINUTES * 60000 || now > endsAt + NO_SHOW_GRACE_MINUTES * 60000) {
      throw new AppError('Check-in is only available near the scheduled appointment time.', 409);
    }
    const claimed = await Appointment.findOneAndUpdate(
      { _id: appointmentId, status: APPOINTMENT_STATUS.CONFIRMED },
      { $set: { status: APPOINTMENT_STATUS.CHECKED_IN } },
      { new: true }
    );
    if (!claimed) throw new AppError('Appointment was changed by another request.', 409);
  }

  let queueEntry = await QueueEntry.findOne({ appointmentId: appointment._id });
  if (!queueEntry) {
    try {
      const queueResult = await queueService.joinQueue({
        serviceId: appointment.serviceId,
        customerId: appointment.customerId,
        customerName: appointment.customerName,
        customerPhone: appointment.customerPhone,
        notes: `Appointment check-in (${appointment.timeSlot.startTime})`,
        priorityScore: 10,
        appointmentId: appointment._id,
        entryType: 'APPOINTMENT',
      });
      queueEntry = queueResult.entry;
    } catch (err) {
      queueEntry = await QueueEntry.findOne({ appointmentId: appointment._id });
      if (!queueEntry) {
        await Appointment.findOneAndUpdate(
          { _id: appointmentId, status: APPOINTMENT_STATUS.CHECKED_IN, queueEntryId: null },
          { $set: { status: APPOINTMENT_STATUS.CONFIRMED } }
        );
        throw err;
      }
    }
  }

  const updated = await Appointment.findOneAndUpdate(
    { _id: appointmentId, status: APPOINTMENT_STATUS.CHECKED_IN, queueEntryId: null },
    { $set: { status: APPOINTMENT_STATUS.IN_QUEUE, queueEntryId: queueEntry._id } },
    { new: true }
  );
  const current = updated || await Appointment.findById(appointmentId);
  if (!current || String(current.queueEntryId) !== String(queueEntry._id)) {
    throw new AppError('Appointment queue association could not be completed.', 409);
  }
  if (updated) emitAppointmentEvent(updated, 'checked_in');
  return { appointment: current, queueEntry };
};

const cancelAppointment = async (appointmentId, customerId) => {
  const appointment = await Appointment.findOne({ _id: appointmentId, customerId });
  if (!appointment) throw new AppError('Appointment not found.', 404);
  if (![APPOINTMENT_STATUS.BOOKED, APPOINTMENT_STATUS.CONFIRMED].includes(appointment.status)) {
    if (appointment.status === APPOINTMENT_STATUS.CANCELLED && appointment.capacityReservationTracked) {
      await releaseSlot({
        serviceId: appointment.serviceId,
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.timeSlot.startTime,
        appointmentId: appointment._id,
      });
    }
    throw new AppError(`Cannot cancel an appointment with status '${appointment.status}'.`, 409);
  }
  const service = await Service.findById(appointment.serviceId).select('cancellationCutoffMin');
  const cutoff = Number(service?.cancellationCutoffMin ?? 60);
  const branchTimeZone = await getBranchTimeZone(appointment.branchId);
  if (Date.now() >= dateTimeMs(appointment.appointmentDate, appointment.timeSlot.startTime, branchTimeZone) - cutoff * 60000) {
    throw new AppError('The cancellation cutoff for this appointment has passed.', 409);
  }

  const cancelled = await Appointment.findOneAndUpdate(
    { _id: appointmentId, customerId, status: { $in: [APPOINTMENT_STATUS.BOOKED, APPOINTMENT_STATUS.CONFIRMED] } },
    { $set: { status: APPOINTMENT_STATUS.CANCELLED }, $unset: { bookingKey: 1 } },
    { new: true }
  );
  if (!cancelled) throw new AppError('Appointment was changed by another request.', 409);

  await releaseSlot({
    serviceId: cancelled.serviceId,
    appointmentDate: cancelled.appointmentDate,
    startTime: cancelled.timeSlot.startTime,
    appointmentId: cancelled.capacityReservationTracked ? cancelled._id : null,
  });
  emitAppointmentEvent(cancelled, 'cancelled');
  return cancelled;
};

const markNoShow = async (appointmentId, scope) => {
  const appointment = await findStaffAppointment(appointmentId, scope);
  if (![APPOINTMENT_STATUS.BOOKED, APPOINTMENT_STATUS.CONFIRMED].includes(appointment.status)) {
    if (appointment.status === APPOINTMENT_STATUS.NO_SHOW && appointment.capacityReservationTracked) {
      await releaseSlot({
        serviceId: appointment.serviceId,
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.timeSlot.startTime,
        appointmentId: appointment._id,
      });
    }
    throw new AppError(`Cannot mark an appointment with status '${appointment.status}' as a no-show.`, 409);
  }
  const branchTimeZone = await getBranchTimeZone(appointment.branchId);
  const endsAt = dateTimeMs(appointment.appointmentDate, appointment.timeSlot.endTime, branchTimeZone);
  if (Date.now() <= endsAt + NO_SHOW_GRACE_MINUTES * 60000) {
    throw new AppError('An appointment can be marked no-show only after its grace period.', 409);
  }

  const noShow = await Appointment.findOneAndUpdate(
    { _id: appointmentId, status: { $in: [APPOINTMENT_STATUS.BOOKED, APPOINTMENT_STATUS.CONFIRMED] } },
    { $set: { status: APPOINTMENT_STATUS.NO_SHOW }, $unset: { bookingKey: 1 } },
    { new: true }
  );
  if (!noShow) throw new AppError('Appointment was changed by another request.', 409);
  await releaseSlot({
    serviceId: noShow.serviceId,
    appointmentDate: noShow.appointmentDate,
    startTime: noShow.timeSlot.startTime,
    appointmentId: noShow.capacityReservationTracked ? noShow._id : null,
  });
  emitAppointmentEvent(noShow, 'status_changed');
  return noShow;
};

const getCustomerAppointments = async (customerId) =>
  Appointment.find({ customerId })
    .populate('serviceId', 'name prefix estimatedDurationMin')
    .populate('organizationId', 'name slug')
    .populate('branchId', 'name address timezone')
    .sort({ appointmentDate: -1, 'timeSlot.startTime': -1 });

const getCustomerAppointment = async (appointmentId, customerId) => {
  const appointment = await Appointment.findOne({ _id: appointmentId, customerId })
    .populate('serviceId', 'name prefix estimatedDurationMin')
    .populate('organizationId', 'name slug')
    .populate('branchId', 'name address timezone');
  if (!appointment) throw new AppError('Appointment not found.', 404);
  return appointment;
};

module.exports = {
  getAvailableSlots,
  bookAppointment,
  checkInAppointment,
  cancelAppointment,
  confirmAppointment,
  markNoShow,
  getCustomerAppointments,
  getCustomerAppointment,
  reserveSlot,
  releaseSlot,
};
