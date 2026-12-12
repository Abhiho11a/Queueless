const mongoose = require('mongoose');
const { isValidTimeZone } = require('../utils/operationalTime');

const operatingHourSchema = new mongoose.Schema(
  {
    dayOfWeek: {
      type: Number, // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
      required: true,
      min: 0,
      max: 6,
    },
    openTime: {
      type: String, // HH:mm 24-hr format (e.g. "09:00")
      default: '09:00',
    },
    closeTime: {
      type: String, // HH:mm 24-hr format (e.g. "17:00")
      default: '17:00',
    },
    isOpen: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const branchSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true,
      maxlength: [100, 'Branch name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Branch code is required'],
      uppercase: true,
      trim: true,
    },
    phone: {
      type: String,
      default: '',
    },
    // IANA timezone for branch-local operational dates/windows (BUG-08).
    // Defaults to UTC so pre-existing branches keep their legacy behavior.
    timezone: {
      type: String,
      default: 'UTC',
      trim: true,
      validate: {
        validator: (value) => !value || isValidTimeZone(value),
        message: 'timezone must be a valid IANA timezone (e.g. Asia/Kolkata)',
      },
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      zipCode: { type: String, default: '' },
      country: { type: String, default: 'USA' },
    },
    operatingHours: {
      type: [operatingHourSchema],
      default: [
        { dayOfWeek: 1, openTime: '09:00', closeTime: '17:00', isOpen: true },
        { dayOfWeek: 2, openTime: '09:00', closeTime: '17:00', isOpen: true },
        { dayOfWeek: 3, openTime: '09:00', closeTime: '17:00', isOpen: true },
        { dayOfWeek: 4, openTime: '09:00', closeTime: '17:00', isOpen: true },
        { dayOfWeek: 5, openTime: '09:00', closeTime: '17:00', isOpen: true },
        { dayOfWeek: 6, openTime: '10:00', closeTime: '14:00', isOpen: false },
        { dayOfWeek: 0, openTime: '10:00', closeTime: '14:00', isOpen: false },
      ],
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

// Unique code per organization
branchSchema.index({ organizationId: 1, code: 1 }, { unique: true });

branchSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

const Branch = mongoose.model('Branch', branchSchema);

module.exports = Branch;
