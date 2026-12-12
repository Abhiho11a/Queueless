const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch ID is required'],
      index: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department ID is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [100, 'Service name cannot exceed 100 characters'],
    },
    prefix: {
      type: String,
      required: [true, 'Token prefix is required'],
      uppercase: true,
      trim: true,
      maxlength: [6, 'Prefix cannot exceed 6 characters'],
      default: 'A',
    },
    description: {
      type: String,
      default: '',
    },
    estimatedDurationMin: {
      type: Number,
      required: true,
      default: 15,
      min: [1, 'Estimated duration must be at least 1 minute'],
      validate: { validator: Number.isInteger, message: 'Estimated duration must be a whole number of minutes.' },
    },
    bufferTimeMin: {
      type: Number,
      default: 2,
      min: 0,
      validate: { validator: Number.isInteger, message: 'Buffer time must be a whole number of minutes.' },
    },
    dailyCapacity: {
      type: Number,
      default: 0, // 0 = unlimited
      min: 0,
    },
    // Number of customers that may book the same appointment time slot (default 1).
    slotCapacity: {
      type: Number,
      default: 1,
      min: [1, 'Slot capacity must be at least 1'],
      validate: { validator: Number.isInteger, message: 'Slot capacity must be a whole number.' },
    },
    allowAppointments: {
      type: Boolean,
      default: true,
    },
    minBookingLeadTimeMin: {
      type: Number,
      default: 0,
      min: 0,
      max: 10080,
      validate: { validator: Number.isInteger, message: 'Booking lead time must be a whole number of minutes.' },
    },
    cancellationCutoffMin: {
      type: Number,
      default: 60,
      min: 0,
      max: 10080,
      validate: { validator: Number.isInteger, message: 'Cancellation cutoff must be a whole number of minutes.' },
    },
    isAppointmentOnly: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Service prefix should be unique per branch
serviceSchema.index({ branchId: 1, prefix: 1 }, { unique: true });

serviceSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

const Service = mongoose.model('Service', serviceSchema);

module.exports = Service;
