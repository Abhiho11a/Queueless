const mongoose = require('mongoose');
const { BRANCH_ASSIGNMENT_STATUS } = require('../constants');

/**
 * BranchAssignment — independently managed, branch-scoped assignments belonging
 * to an OrganizationMembership (Phase 2.0 D2.3 / D4).
 *
 * Why a separate collection (decision): a single branchIds + counterId on the
 * membership cannot represent assignment-specific lifecycle (a temporarily
 * inactive branch assignment while the membership is active, temporary windows,
 * per-assignment audit). This collection gives each assignment its own status,
 * validity window and audit while keeping the membership record clean. It also
 * supports multiple branches AND multiple counters per user.
 *
 * `organizationId` is intentionally duplicated on the assignment so the
 * invariant "assignment org == membership org == branch org" can be enforced
 * without extra joins. Cross-document equality cannot be enforced by a single
 * MongoDB index — it is enforced by the membership service (see
 * services/membership.service.js) plus the compound indexes below.
 */
const branchAssignmentSchema = new mongoose.Schema(
  {
    membershipId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OrganizationMembership',
      required: [true, 'Membership ID is required'],
      index: true,
    },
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
    },
    serviceIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
      default: [],
    },
    counterIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Counter' }],
      default: [],
    },
    // Per-assignment toggle, independent of membership status.
    status: {
      type: String,
      enum: Object.values(BRANCH_ASSIGNMENT_STATUS),
      default: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    },
    // Optional temporary assignment window.
    validFrom: { type: Date, default: null },
    validUntil: { type: Date, default: null },
    // Audit.
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    assignedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// ---------------------------------------------------------------- Indexes ----
// One assignment per (membership, branch) — prevents duplicate assignments,
// including a reactivation while an INACTIVE assignment for the same branch
// still exists. This subsumes (and supersedes) a partial-unique-on-ACTIVE
// index; see PHASE_2_1_MEMBERSHIP_CORE_IMPLEMENTATION.md.
branchAssignmentSchema.index({ membershipId: 1, branchId: 1 }, { unique: true });

// Queries for "all active assignments in an org / branch".
branchAssignmentSchema.index({ organizationId: 1, branchId: 1, status: 1 });
// Queries scoped to a single membership.
branchAssignmentSchema.index({ membershipId: 1, status: 1 });

// -------------------------------------------------------------- Validation ----
// validUntil must be later than validFrom when both are provided.
branchAssignmentSchema.pre('validate', function (next) {
  if (this.validFrom && this.validUntil && this.validUntil <= this.validFrom) {
    return next(new Error('validUntil must be later than validFrom'));
  }
  return next();
});

branchAssignmentSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.__v;
  return obj;
};

module.exports = mongoose.model('BranchAssignment', branchAssignmentSchema);
