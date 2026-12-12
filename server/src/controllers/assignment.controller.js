/**
 * Phase 2.6 — BranchAssignment controller.
 *
 * Closes the Phase 2.5 gap: BranchManager CRUD exposed as a first-class API.
 * Authorization is enforced here independent of the rollout mode because this
 * is new membership-native functionality (it does not depend on legacy role
 * fallback). The membership middleware attaches req.membership / req.scope;
 * this controller verifies:
 *   - an ACTIVE membership is present,
 *   - the actor holds the assignment-management permission,
 *   - the target branch is inside the actor's authorized scope,
 *   - integrity rules (org/branch/service/counter consistency) hold,
 *   - every mutation is recorded in the append-only audit log.
 */
const membershipService = require('../services/membership.service');
const BranchAssignment = require('../models/BranchAssignment');
const { recordAudit } = require('../services/audit.service');
const { withTransaction } = require('../utils/transaction');
const { ApiResponse, AppError } = require('../utils/apiResponse');
const { BRANCH_ASSIGNMENT_STATUS, AUDIT_ACTIONS } = require('../constants');

const TEAM_MANAGE_PERM = 'team:manage_branch_assignments';
const TEAM_CHANGE_SCOPE_PERM = 'team:change_assignment_scope';

function requireActiveMembership(req) {
  if (!req.membership || !req.scope) {
    throw new AppError('An active organization membership is required.', 403);
  }
  if (req.scope.platform) {
    throw new AppError('Platform administrators cannot manage organization assignments.', 403);
  }
  if (req.membership.status !== 'ACTIVE') {
    throw new AppError('Your organization membership is not active.', 403);
  }
}

/** Assert actor has the permission (fail closed regardless of rollout mode). */
function requirePermission(req, permission) {
  const policy = require('../policies/permissions');
  const perms = policy.permissionsForMembershipRole(req.membership.role);
  if (!policy.hasPermission(perms, permission)) {
    throw new AppError('You do not have permission to perform this action.', 403);
  }
}

/** Assert a target branch is within the actor's scope. */
function assertBranchWithinScope(req, branchId) {
  const scope = req.scope;
  if (scope.orgWide) return;
  if (!branchId || !scope.branches || !scope.branches.includes(String(branchId))) {
    throw new AppError('You do not have access to this branch.', 403);
  }
}

/** Normalize integrity/validation errors to 422; pass others through. */
function normalizeError(err, res, next) {
  if (err && err.name === 'ValidationError') {
    return ApiResponse.error(res, 422, err.message || 'Validation failed');
  }
  return next(err);
}

/** Fetch the raw assignment (unpopulated) so branchId is a plain ObjectId. */
async function getRawAssignment(assignmentId) {
  const a = await BranchAssignment.findById(assignmentId).select('branchId organizationId').lean();
  if (!a) throw new AppError('Branch assignment not found', 404);
  return a;
}

/** GET /api/assignments */
const listAssignments = async (req, res, next) => {
  try {
    requireActiveMembership(req);
    requirePermission(req, TEAM_MANAGE_PERM);

    const organizationId = String(req.membership.organizationId);
    let branchId = req.query.branchId || null;
    if (branchId) {
      assertBranchWithinScope(req, branchId);
    } else if (!req.scope.orgWide && req.scope.branches && req.scope.branches.length > 0) {
      // Restrict listing to authorized branches (no cross-branch leakage).
      branchId = { $in: req.scope.branches };
    }

    const assignments = await membershipService.listBranchAssignments({ organizationId, branchId });
    return ApiResponse.success(res, 200, 'Branch assignments retrieved', assignments);
  } catch (err) {
    next(err);
  }
};

/** POST /api/assignments */
const createAssignment = async (req, res, next) => {
  try {
    requireActiveMembership(req);
    requirePermission(req, TEAM_MANAGE_PERM);

    const { branchId, serviceIds = [], counterIds = [], validFrom = null, validUntil = null } = req.body;
    if (!branchId) throw new AppError('branchId is required', 400);
    assertBranchWithinScope(req, branchId);

    const assignment = await withTransaction(async (session) => {
      const created = await membershipService.createBranchAssignment({
        membershipId: String(req.body.membershipId),
        organizationId: String(req.membership.organizationId),
        branchId: String(branchId),
        serviceIds,
        counterIds,
        status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
        validFrom,
        validUntil,
        assignedBy: req.user.id,
        assignedAt: new Date(),
      });
      return created;
    });

    return ApiResponse.created(res, 'Branch assignment created', assignment);
  } catch (err) {
    normalizeError(err, res, next);
  }
};

/** PATCH /api/assignments/:id */
const updateAssignment = async (req, res, next) => {
  try {
    requireActiveMembership(req);
    requirePermission(req, TEAM_CHANGE_SCOPE_PERM);

    const existing = await getRawAssignment(req.params.id);
    if (String(existing.organizationId) !== String(req.membership.organizationId)) {
      throw new AppError('Branch assignment not found', 404);
    }
    assertBranchWithinScope(req, String(existing.branchId));

    const { serviceIds, counterIds, validFrom, validUntil } = req.body;
    const assignment = await withTransaction(async (session) => {
      const updated = await membershipService.updateBranchAssignment(req.params.id, {
        serviceIds,
        counterIds,
        validFrom,
        validUntil,
        session,
      });
      await recordAudit({
        actorId: req.user.id,
        organizationId: req.membership.organizationId,
        branchId: existing.branchId,
        action: AUDIT_ACTIONS.BRANCH_ASSIGNMENT_UPDATED,
        resourceType: 'BRANCH_ASSIGNMENT',
        resourceId: updated._id,
        metadata: { updated: ['serviceIds', 'counterIds', 'validFrom', 'validUntil'] },
        session,
      });
      return updated;
    });

    return ApiResponse.success(res, 200, 'Branch assignment updated', assignment);
  } catch (err) {
    next(err);
  }
};


/** POST /api/assignments/:id/deactivate | /reactivate */
const setAssignmentStatus = async (req, res, next) => {
  try {
    requireActiveMembership(req);
    requirePermission(req, TEAM_MANAGE_PERM);

    const targetStatus = req.path.endsWith('/reactivate')
      ? BRANCH_ASSIGNMENT_STATUS.ACTIVE
      : BRANCH_ASSIGNMENT_STATUS.INACTIVE;

    const existing = await getRawAssignment(req.params.id);
    if (String(existing.organizationId) !== String(req.membership.organizationId)) {
      throw new AppError('Branch assignment not found', 404);
    }
    assertBranchWithinScope(req, String(existing.branchId));

    let assignment;
    try {
      assignment = await membershipService.setBranchAssignmentStatus(req.params.id, targetStatus);
    } catch (err) {
      return normalizeError(err, res, next);
    }

    await recordAudit({
      actorId: req.user.id,
      organizationId: req.membership.organizationId,
      branchId: existing.branchId,
      action: AUDIT_ACTIONS.BRANCH_ASSIGNMENT_DEACTIVATED,
      resourceType: 'BRANCH_ASSIGNMENT',
      resourceId: assignment._id,
      metadata: { status: targetStatus },
    });

    return ApiResponse.success(res, 200, `Branch assignment ${targetStatus.toLowerCase()}`, assignment);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listAssignments,
  createAssignment,
  updateAssignment,
  setAssignmentStatus,
};
