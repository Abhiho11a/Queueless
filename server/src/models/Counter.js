const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
      index: true,
    },
    // Legacy branch/department references preserved for backward compatibility.
    // New counter-wise architecture owns counters directly at the organization level.
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    // User-configurable fields (simplified architecture).
    // NOTE: no schema-level default — legacy counters (created before the
    // simplified schema) only have `counterNumber`. A "Counter" default would
    // collide with the per-organization unique index below.
    name: {
      type: String,
      trim: true,
      maxlength: [100, 'Counter name cannot exceed 100 characters'],
    },
    category: {
      type: String,
      trim: true,
      maxlength: [50, 'Category cannot exceed 50 characters'],
      default: 'General',
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    // Legacy counterNumber preserved for backward compatibility.
    counterNumber: {
      type: String,
      default: null,
      trim: true,
    },
    // Legacy supported service references preserved for backward compatibility.
    supportedServiceIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Service',
      },
    ],
    currentStaffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    currentServingEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QueueEntry',
      default: null,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'PAUSED', 'OFFLINE'],
      default: 'INACTIVE',
      index: true,
    },
    // Admin credentials for counter management (call next, pause, etc.)
    adminEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    adminPasswordHash: {
      type: String,
      default: '',
    },
    // Queue configuration (Phase 3).
    queueConfiguration: {
      minWaitingTime: { type: Number, default: 0, min: 0 },
      maxQueueCapacity: { type: Number, default: 0, min: 0 }, // 0 = unlimited
      estimatedServiceDuration: { type: Number, default: 15, min: 1 },
      tokenPrefix: { type: String, default: 'Q', trim: true, maxlength: 6 },
      allowWalkIn: { type: Boolean, default: true },
      allowOnlineBooking: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
  }
);

// Counter name must be unique per organization (simplified architecture).
// Partial index: only documents that actually carry a name participate, so
// legacy counters that only have `counterNumber` do not all collapse onto the
// same (organizationId, null) key.
counterSchema.index(
  { organizationId: 1, name: 1 },
  { unique: true, partialFilterExpression: { name: { $type: 'string' } } }
);

// NOTE: The legacy partial unique index on { branchId, counterNumber }
// has been removed. Counters in the simplified architecture do not require
// branchId or counterNumber. Multiple counters under the same organization
// are now distinguished by their unique _id and by the (organizationId, name)
// compound index above. Removing this index prevents E11000 duplicate key
// errors when creating multiple counters with branchId=null.

counterSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

const Counter = mongoose.model('Counter', counterSchema);

module.exports = Counter;