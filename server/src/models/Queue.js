const mongoose = require('mongoose');

const queueSchema = new mongoose.Schema(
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
    // Counter-wise queue ownership (simplified architecture).
    counterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Counter',
      default: null,
      index: true,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['OPEN', 'PAUSED', 'CLOSED'],
      default: 'OPEN',
      index: true,
    },
    currentTokenNumber: {
      type: String,
      default: null,
    },
    lastIssuedTokenNumber: {
      type: String,
      default: null,
    },
    totalIssuedToday: {
      type: Number,
      default: 0,
    },
    totalServedToday: {
      type: Number,
      default: 0,
    },
    totalWaiting: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// One daily queue document per counter per day (simplified architecture).
// Partial: service-based (legacy) queues have counterId = null, and a plain
// unique index would allow only one such document per day per database.
queueSchema.index(
  { counterId: 1, date: 1 },
  { unique: true, partialFilterExpression: { counterId: { $type: 'objectId' } } }
);

// Legacy unique index on serviceId + date preserved for existing data.
queueSchema.index(
  { serviceId: 1, date: 1 },
  { unique: true, partialFilterExpression: { serviceId: { $type: 'objectId' } } }
);

queueSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

const Queue = mongoose.model('Queue', queueSchema);

module.exports = Queue;
