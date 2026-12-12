const mongoose = require('mongoose');

/**
 * Notification Model
 * Persists event-triggered in-app notifications for customers and staff.
 *
 * Types:
 *  - TICKET_CALLED      → "Your number A-12 is being called at Counter 3"
 *  - QUEUE_POSITION     → "5 people ahead of you"
 *  - TICKET_COMPLETED   → "Service completed – thank you!"
 *  - TICKET_SKIPPED     → "You were skipped – please check in again"
 *  - APPOINTMENT_BOOKED → "Appointment confirmed for 10:30 AM"
 *  - APPOINTMENT_REMINDER → "Your appointment is in 15 minutes"
 *  - SYSTEM             → Generic system messages
 */
const notificationSchema = new mongoose.Schema(
  {
    // The user who should receive this notification
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    // Notification category
    type: {
      type: String,
      enum: [
        'TICKET_CALLED',
        'QUEUE_POSITION',
        'TICKET_COMPLETED',
        'TICKET_SKIPPED',
        'TICKET_NO_SHOW',
        'APPOINTMENT_BOOKED',
        'APPOINTMENT_REMINDER',
        'SYSTEM',
      ],
      required: true,
    },

    // Short headline shown in the bell dropdown
    title: {
      type: String,
      required: true,
      maxlength: 120,
    },

    // Full descriptive message
    message: {
      type: String,
      required: true,
      maxlength: 500,
    },

    // Whether the user has read (dismissed) this notification
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },

    // Optional link refs – used by the client to deep-link
    metadata: {
      queueEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'QueueEntry' },
      appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
      serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
      tokenNumber: { type: String },
      counterName: { type: String },
      position: { type: Number },
    },

    // Optional expiry – notifications expire after 24 h by default (TTL index)
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expires: 0 }, // MongoDB TTL index – remove doc when expiresAt passes
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for fast per-user unread queries
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
