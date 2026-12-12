const mongoose = require('mongoose');
const { ORGANIZATION_LIFECYCLE } = require('../constants');

const INDUSTRY_TYPES = Object.freeze([
  'HEALTHCARE',
  'EDUCATION',
  'BANKING',
  'GOVERNMENT',
  'RETAIL',
  'SERVICE_CENTER',
  'OTHER',
]);

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    industryType: {
      type: String,
      enum: INDUSTRY_TYPES,
      default: 'OTHER',
    },
    logoUrl: {
      type: String,
      default: '',
    },
    branding: {
      primaryColor: { type: String, default: '#4f46e5' }, // Indigo default
      accentColor: { type: String, default: '#06b6d4' },  // Cyan default
    },
    settings: {
      allowWalkIns: { type: Boolean, default: true },
      allowAppointments: { type: Boolean, default: true },
      maxAdvanceBookingDays: { type: Number, default: 7 },
      notificationPreferences: {
        inApp: { type: Boolean, default: true },
        sms: { type: Boolean, default: false },
        email: { type: Boolean, default: true },
      },
    },
    // Initial organization administrator provisioned by Super Admin.
    adminEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    adminName: {
      type: String,
      trim: true,
      default: null,
    },
    status: {
      type: String,
      // Additive lifecycle states (Phase 2.0 D2.5 / D8). Legacy ACTIVE /
      // INACTIVE remain valid and readable; no bulk migration is executed.
      enum: Object.values(ORGANIZATION_LIFECYCLE),
      default: ORGANIZATION_LIFECYCLE.ACTIVE,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Helper method to produce public JSON representation
organizationSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

// Operational states allow queue/appointment operations. PENDING owner
// activation and ONBOARDING block operations; SUSPENDED/ARCHIVED block too.
organizationSchema.statics.isOperational = (status) =>
  status === ORGANIZATION_LIFECYCLE.ACTIVE;

// States that block invitation issuance / acceptance entirely.
organizationSchema.statics.isBlockedForInvitations = (status) =>
  status === ORGANIZATION_LIFECYCLE.SUSPENDED ||
  status === ORGANIZATION_LIFECYCLE.ARCHIVED;

const Organization = mongoose.model('Organization', organizationSchema);

module.exports = {
  Organization,
  INDUSTRY_TYPES,
};
