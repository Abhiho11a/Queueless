const mongoose = require('mongoose');

const QUEUE_ENTRY_STATUS = Object.freeze({
  WAITING: 'WAITING',
  CALLED: 'CALLED',
  IN_SERVICE: 'IN_SERVICE',
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
  NO_SHOW: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
});

const queueEntrySchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    // Legacy branch/service references preserved for backward compatibility.
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      default: null,
      index: true,
    },
    // Counter-wise entry ownership (simplified architecture).
    counterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Counter',
      default: null,
      index: true,
    },
    queueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Queue',
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
    },
    customerPhone: {
      type: String,
      default: '',
    },
    customerEmail: {
      type: String,
      default: '',
    },
    tokenNumber: {
      type: String,
      required: true,
      index: true,
    },
    sequenceNumber: {
      type: Number,
      required: true,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    entryType: {
      type: String,
      enum: ['WALK_IN', 'APPOINTMENT'],
      default: 'WALK_IN',
    },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(QUEUE_ENTRY_STATUS),
      default: QUEUE_ENTRY_STATUS.WAITING,
      index: true,
    },
    priorityScore: {
      type: Number,
      default: 0, // Higher score = higher priority in "call next" sorting
      index: true,
    },
    assignedCounterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Counter',
      default: null,
    },
    servedByStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: String,
      default: '',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    calledAt: {
      type: Date,
      default: null,
    },
    serviceStartedAt: {
      type: Date,
      default: null,
    },
    serviceCompletedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    completedBy: {
      type: String,
      enum: ['STAFF', 'CUSTOMER', 'SYSTEM', null],
      default: null,
    },
    metrics: {
      waitTimeSeconds: { type: Number, default: 0 },
      serviceTimeSeconds: { type: Number, default: 0 },
      totalDurationSeconds: { type: Number, default: 0 },
    },
    // Sentinel used to enforce the ONE-active-token-per-customer business rule at the
    // database level. Holds a string while the ticket is active (WAITING/CALLED/
    // IN_SERVICE); null once terminal. Backed by a partial UNIQUE index so concurrent
    // joins cannot create duplicate active tickets for the same identity.
    activeTokenGroup: {
      type: String,
      default: null,
    },
    // Secure, unguessable capability token used for PUBLIC (guest) ticket tracking.
    // Only its SHA-256 hash is persisted; the raw token is returned once at join time
    // and used as an access capability so a guest cannot track someone else's ticket
    // by guessing an ObjectId. Not serialized to clients.
    trackTokenHash: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for optimal counter-wise queue ordering
queueEntrySchema.index({ counterId: 1, date: 1, status: 1, priorityScore: -1, sequenceNumber: 1 });

// Legacy compound index on serviceId preserved for existing data.
// NOTE: partialFilterExpression must use operators MongoDB supports — `$ne`
// compiles to an unsupported `$not` and would make index creation fail.
queueEntrySchema.index(
  { serviceId: 1, date: 1, status: 1, priorityScore: -1, sequenceNumber: 1 },
  { partialFilterExpression: { serviceId: { $type: 'objectId' } } }
);

// Database-level enforcement of "one active token per customer per day".
// Only documents that carry an activeTokenGroup STRING participate in the unique
// constraint, so terminal tickets (activeTokenGroup = null) never block a later join.
queueEntrySchema.index(
  { activeTokenGroup: 1, date: 1 },
  { unique: true, partialFilterExpression: { activeTokenGroup: { $type: 'string' } } }
);
queueEntrySchema.index(
  { appointmentId: 1 },
  { unique: true, partialFilterExpression: { appointmentId: { $type: 'objectId' } } }
);

queueEntrySchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

const QueueEntry = mongoose.model('QueueEntry', queueEntrySchema);

module.exports = {
  QueueEntry,
  QUEUE_ENTRY_STATUS,
};
