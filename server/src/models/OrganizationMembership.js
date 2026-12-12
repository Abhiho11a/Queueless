const mongoose = require('mongoose');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
} = require('../constants');

/**
 * OrganizationMembership — connects a User account to an Organization with a
 * canonical organizational role (Phase 2.0 D2.2 / D3 / D4).
 *
 * This is the authoritative per-organization authorization record. It is
 * separate and distinct from the legacy User.role / User.organizationId /
 * User.assignedBranchId fields, which remain for backward compatibility only.
 *
 * Lifecycle: PENDING -> ACTIVE -> INACTIVE. Only ACTIVE grants access.
 */
const organizationMembershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization ID is required'],
    },
    role: {
      type: String,
      enum: {
        values: Object.values(MEMBERSHIP_ROLES),
        message: '{VALUE} is not a valid organizational role',
      },
      required: [true, 'Role is required'],
    },
    status: {
      type: String,
      enum: Object.values(MEMBERSHIP_STATUS),
      default: MEMBERSHIP_STATUS.PENDING,
    },
    // Organization-manager scope. Meaningful ONLY for ORGANIZATION_MANAGER.
    // ORG_WIDE => all branches (branchIds ignored/empty).
    // SELECTED_BRANCHES => branchIds must be non-empty.
    managerScope: {
      type: String,
      enum: {
        values: Object.values(MANAGER_SCOPE),
        message: '{VALUE} is not a valid manager scope',
      },
      default: null,
    },
    // Manager / branch-manager / staff scope. Must be non-empty when
    // managerScope === SELECTED_BRANCHES. Staff access is derived from active
    // BranchAssignment documents, NOT from these arrays alone.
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
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    invitedAt: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    // Reserved for future per-scope grants. Not used in v1.
    permissions: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

// ---------------------------------------------------------------- Indexes ----
// One membership per user per organization (regardless of status).
organizationMembershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });

// Queries for org managers / owners / staff by role + status.
organizationMembershipSchema.index({ organizationId: 1, role: 1, status: 1 });

// At most one ACTIVE ORGANIZATION_OWNER per organization (Phase 2.0 D2.2 / D10).
organizationMembershipSchema.index(
  { organizationId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      $and: [
        { role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER },
        { status: MEMBERSHIP_STATUS.ACTIVE },
      ],
    },
  }
);

// -------------------------------------------------------------- Validation ----
// Enforce the scope rules from Phase 2.0 D4 at the document level.
organizationMembershipSchema.pre('validate', function (next) {
  if (this.role === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER) {
    if (!this.managerScope) {
      return next(new Error('managerScope is required for ORGANIZATION_MANAGER memberships'));
    }
    if (
      this.managerScope === MANAGER_SCOPE.SELECTED_BRANCHES &&
      (!Array.isArray(this.branchIds) || this.branchIds.length === 0)
    ) {
      return next(new Error('branchIds must be non-empty when managerScope is SELECTED_BRANCHES'));
    }
  } else {
    // Non-manager roles cannot carry a manager scope.
    this.managerScope = null;
  }
  return next();
});

organizationMembershipSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

module.exports = mongoose.model('OrganizationMembership', organizationMembershipSchema);
