const mongoose = require('mongoose');
const {
  MEMBERSHIP_ROLES,
  MANAGER_SCOPE,
  INVITATION_STATUS,
} = require('../constants');

/**
 * OrganizationInvitation — secure invitation to join an organization in an
 * intended role (Phase 2.0 D2.4 / D7).
 *
 * Security model:
 * - Only `tokenHash` (SHA-256 of a crypto.randomBytes(32) token) is persisted.
 *   The raw token is NEVER stored. tokenHash is select:false so it is never
 *   returned in normal queries/serialization.
 * - tokenHash is unique => single-use lookup.
 * - Partial unique index on (email, organizationId) where status=PENDING
 *   enforces the "at most one PENDING invitation per email+org" rule.
 *
 * Lifecycle: PENDING -> ACCEPTED | EXPIRED | REVOKED. Records are preserved
 * for auditing (no TTL deletion).
 */
const organizationInvitationSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
      index: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Inviter is required'],
    },
    intendedRole: {
      type: String,
      enum: {
        values: Object.values(MEMBERSHIP_ROLES),
        message: '{VALUE} is not a valid intended role',
      },
      required: [true, 'Intended role is required'],
    },
    // Only meaningful when intendedRole === ORGANIZATION_MANAGER.
    managerScope: {
      type: String,
      enum: Object.values(MANAGER_SCOPE),
      default: null,
    },
    // Scope fixed at invite time, validated at acceptance.
    branchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
      default: [],
    },
    serviceIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
      default: [],
    },
    counterIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Counter' }],
      default: [],
    },
    tokenHash: {
      type: String,
      required: [true, 'Token hash is required'],
      select: false, // never returned by default
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiry is required'],
    },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: Object.values(INVITATION_STATUS),
      default: INVITATION_STATUS.PENDING,
    },
  },
  { timestamps: true }
);

// ---------------------------------------------------------------- Indexes ----
organizationInvitationSchema.index({ email: 1, organizationId: 1, status: 1 });

// Single-use token lookup.
organizationInvitationSchema.index({ tokenHash: 1 }, { unique: true });

// At most one PENDING invitation per (email, organizationId).
organizationInvitationSchema.index(
  { email: 1, organizationId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: INVITATION_STATUS.PENDING,
    },
  }
);

organizationInvitationSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  delete obj.tokenHash; // belt-and-braces: never serialize the hash either
  return obj;
};

module.exports = mongoose.model('OrganizationInvitation', organizationInvitationSchema);
