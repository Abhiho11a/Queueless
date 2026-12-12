const mongoose = require('mongoose');

// Tracks how many appointments are currently reserved for a given service + date
// + time slot. Used as an atomic, concurrency-safe capacity guard so two
// simultaneous booking requests cannot exceed the configured slot capacity.
const slotReservationSchema = new mongoose.Schema(
  {
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    appointmentDate: {
      type: String, // YYYY-MM-DD
      required: true,
    },
    startTime: {
      type: String, // "HH:MM"
      required: true,
    },
    // Number of reservations currently held for this slot (active/checked-in).
    reserved: {
      type: Number,
      default: 0,
    },
    appointmentIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
    }],
    // Max reservations allowed for this slot (from service capacity; default 1).
    capacity: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
    collection: 'slotreservations',
  }
);

// One reservation record per service/date/slot. Partial unique index listed the
// concurrent upsert race: only one document can be created per slot.
slotReservationSchema.index(
  { serviceId: 1, appointmentDate: 1, startTime: 1 },
  { unique: true }
);

const SlotReservation = mongoose.model('SlotReservation', slotReservationSchema);

module.exports = SlotReservation;
