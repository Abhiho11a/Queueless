const { getIO } = require('../config/socket');

const EVENT_NAMES = Object.freeze({
  booked: 'appointment:booked',
  cancelled: 'appointment:cancelled',
  checked_in: 'appointment:checked_in',
  status_changed: 'appointment:status_changed',
});

const emitAppointmentEvent = (appointment, action) => {
  const eventName = EVENT_NAMES[action];
  if (!eventName || !appointment) return;

  const payload = {
    appointmentId: String(appointment._id),
    organizationId: String(appointment.organizationId),
    branchId: String(appointment.branchId),
    serviceId: String(appointment.serviceId),
    appointmentDate: appointment.appointmentDate,
    timeSlot: appointment.timeSlot,
    status: appointment.status,
    timestamp: new Date().toISOString(),
  };

  try {
    const io = getIO();
    io
      .to(`user:${appointment.customerId}`)
      .to(`branch:${appointment.branchId}`)
      .emit(eventName, payload);
  } catch (err) {
    console.warn(`[Socket] Failed to emit ${eventName}:`, err.message);
  }
};

module.exports = { emitAppointmentEvent, EVENT_NAMES };
