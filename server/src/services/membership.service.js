const jwt = require('jsonwebtoken');
const OrganizationMembership = require('../models/OrganizationMembership');
const BranchAssignment = require('../models/BranchAssignment');
const Branch = require('../models/Branch');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const { Organization } = require('../models/Organization');
const config = require('../config/environment');
const {
  MEMBERSHIP_STATUS,
  MEMBERSHIP_ROLES,
  BRANCH_ASSIGNMENT_STATUS,
  MANAGER_SCOPE,
} = require('../constants');
const { AppError } = require('../utils/apiResponse');

/**
 * Membership / assignment relationship-integrity helpers (Phase 2.0 D1 / D2.3).
 *
 * MongoDB indexes CANNOT enforce cross-document equality (e.g. "the assignment's
 * organizationId equals its membership's organizationId equals its branch's
 * organizationId"). These async service helpers are the authoritative guard for
 * those invariants and are expected to be used by controllers in Phase 2.2+.
 */

/**
 * Validate that a BranchAssignment's cross-document references are consistent
 * with its parent membership and the organization hierarchy.
 *
 * Checks (per Phase 2.1 spec, §3 Data integrity):
 *  1. The referenced membership exists.
 *  2. The referenced branch exists.
 *  3. The assignment's organization matches the membership's organization.
 *  4. The branch belongs to that same organization.
 *  5. Assigned services belong to the assigned branch (and org).
 *  6. Assigned counters belong to the assigned branch (and org).
 *  7. (validFrom/validUntil ordering is enforced by the BranchAssignment model.)
 *  8. An inactive membership cannot acquire a new active assignment.
 *
 * @param {object} params
 * @param {string} params.membershipId
 * @param {string} [params.organizationId] — if provided, must equal membership org
 * @param {string} params.branchId
 * @param {string[]} [params.serviceIds]
 * @param {string[]} [params.counterIds]
 * @param {'ACTIVE'|'INACTIVE'} [params.status] — 'ACTIVE' triggers rule 8
 * @returns {Promise<{ok: boolean, error?: string}>}
 */
async function validateBranchAssignmentIntegrity({
  membershipId,
  organizationId = null,
  branchId,
  serviceIds = [],
  counterIds = [],
  status = 'ACTIVE',
}) {
  if (!membershipId || !branchId) {
    return { ok: false, error: 'membershipId and branchId are required' };
  }

  // 1. Membership must exist.
  const membership = await OrganizationMembership.findById(membershipId)
    .select('organizationId status')
    .lean();
  if (!membership) {
    return { ok: false, error: 'Membership not found' };
  }

  // 3. If an organizationId was supplied, it must match the membership's org.
  if (organizationId && String(membership.organizationId) !== String(organizationId)) {
    return { ok: false, error: 'Assignment organizationId does not match membership organizationId' };
  }
  const targetOrgId = membership.organizationId;

  // 2 + 4. Branch must exist and belong to the same organization.
  const branch = await Branch.findOne({ _id: branchId, organizationId: targetOrgId }).lean();
  if (!branch) {
    return { ok: false, error: 'Branch not found or belongs to a different organization' };
  }

  // 5. Services must belong to the branch (and org).
  if (serviceIds.length > 0) {
    const count = await Service.countDocuments({
      _id: { $in: serviceIds },
      branchId: branch._id,
      organizationId: targetOrgId,
    });
    if (count !== serviceIds.length) {
      return { ok: false, error: 'One or more services do not belong to the assigned branch' };
    }
  }

  // 6. Counters must belong to the branch (and org).
  if (counterIds.length > 0) {
    const count = await Counter.countDocuments({
      _id: { $in: counterIds },
      branchId: branch._id,
      organizationId: targetOrgId,
    });
    if (count !== counterIds.length) {
      return { ok: false, error: 'One or more counters do not belong to the assigned branch' };
    }
  }

  // 8. An inactive membership cannot acquire a new ACTIVE assignment.
  if (status === 'ACTIVE' && membership.status !== MEMBERSHIP_STATUS.ACTIVE) {
    return { ok: false, error: 'Cannot assign to a membership that is not ACTIVE' };
  }

  return { ok: true };
}

/**
 * Convenience wrapper for creating a BranchAssignment with integrity checking.
 * Throws an Error when validation fails so callers/controllers get a
 * 400/403-appropriate failure without reaching Mongo.
 *
 * @returns {Promise<import('../models/BranchAssignment')>}
 */
async function createBranchAssignment(payload, session = null) {
  const integrity = await validateBranchAssignmentIntegrity(payload);
  if (!integrity.ok) {
    const err = new Error(integrity.error);
    err.name = 'ValidationError';
    throw err;
  }
  const BranchAssignment = require('../models/BranchAssignment');
  const assignment = new BranchAssignment({
    membershipId: payload.membershipId,
    organizationId: payload.organizationId || (await OrganizationMembership.findById(payload.membershipId).select('organizationId').lean()).organizationId,
    branchId: payload.branchId,
    serviceIds: payload.serviceIds || [],
    counterIds: payload.counterIds || [],
    status: payload.status || 'ACTIVE',
    validFrom: payload.validFrom || null,
    validUntil: payload.validUntil || null,
    assignedBy: payload.assignedBy || null,
    assignedAt: payload.assignedAt || new Date(),
  });
  return assignment.save({ session });
}

// ── Workspace context (Phase 2.0 D6) ───────────────────────────────────────
// The selected workspace is a short-lived, signed JWT that references a
// membership. The SIGNED value is never trusted on its own: the middleware
// reloads the membership from the DB and re-checks status/ownership on every
// request, so a stale or revoked context fails closed.

function signWorkspaceToken({ membershipId, userId, sessionVersion }) {
  // Bind the workspace context to the user's current sessionVersion so a
  // password change / logout (which bumps it) also invalidates outstanding
  // workspace tokens instead of leaving a 15-minute side channel (BUG-06).
  const sv = sessionVersion === undefined || sessionVersion === null ? 0 : Number(sessionVersion);
  return jwt.sign(
    { type: 'workspace', mid: String(membershipId), uid: String(userId), sv },
    config.JWT_SECRET,
    { expiresIn: '15m' }
  );
}

function verifyWorkspaceToken(token) {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    if (!decoded || decoded.type !== 'workspace' || !decoded.mid || !decoded.uid) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * List the authenticated user's memberships (sanitized; never exposes token
 * hashes). Returns each membership with an org summary and its scope summary.
 */
async function listUserMemberships(userId) {
  const memberships = await OrganizationMembership.find({ userId })
    .select('-permissions')
    .lean();
  const orgIds = [...new Set(memberships.map((m) => String(m.organizationId)))];
  const orgs = await Organization.find({ _id: { $in: orgIds } })
    .select('name slug status industryType')
    .lean();
  const orgMap = new Map(orgs.map((o) => [String(o._id), o]));

  return memberships.map((m) => {
    const org = orgMap.get(String(m.organizationId)) || null;
    return {
      _id: m._id,
      organizationId: m.organizationId,
      organization: org,
      role: m.role,
      status: m.status,
      managerScope: m.managerScope || null,
      branchIds: m.branchIds || [],
      serviceIds: m.serviceIds || [],
      counterIds: m.counterIds || [],
      activatedAt: m.activatedAt || null,
      active: m.status === MEMBERSHIP_STATUS.ACTIVE,
    };
  });
}

/**
 * Create a new membership for a user in an organization.
 * role should be one of MEMBERSHIP_ROLES (e.g., ORGANIZATION_OWNER).
 * status defaults to ACTIVE.
 */
async function createMembership({ userId, organizationId, role, status = MEMBERSHIP_STATUS.ACTIVE }, session = null) {
  // Prevent duplicate membership for same user and organization
  const existing = await OrganizationMembership.findOne({ userId, organizationId }).session(session || undefined);
  if (existing) {
    // Conflict – membership already exists (any status)
    throw new AppError('Membership already exists for this user and organization', 409);
  }

  // Basic validation
  if (!userId || !organizationId || !role) {
    throw new AppError('userId, organizationId and role are required', 400);
  }
  // Ensure role is valid
  const validRoles = Object.values(MEMBERSHIP_ROLES);
  if (!validRoles.includes(role)) {
    throw new AppError(`Invalid membership role: ${role}`, 400);
  }

  const membership = new OrganizationMembership({
    userId,
    organizationId,
    role,
    status,
    managerScope: null,
    branchIds: [],
    serviceIds: [],
    counterIds: [],
    activatedAt: status === MEMBERSHIP_STATUS.ACTIVE ? new Date() : null,
  });
  // Save with optional session for transaction support
  return session ? membership.save({ session }) : membership.save();
}

/**
 * Resolve the active membership for a user, honoring an optional signed
 * workspace context. Rules (Phase 2.0 D6):
 *  - A workspace token is used only if it belongs to this user and its
 *    membership is ACTIVE.
 *  - If no workspace token, fall back to the single active membership (if
 *    exactly one exists). Multiple active memberships require explicit
 *    selection.
 */
async function resolveActiveMembership(userId, opts = {}) {
  const { workspaceToken } = opts;

  if (workspaceToken) {
    const decoded = verifyWorkspaceToken(workspaceToken);
    if (decoded && String(decoded.uid) === String(userId)) {
      // A workspace token minted before a password change/logout carries a
      // stale (or absent = 0) sessionVersion claim; fail closed in that case.
      // Loading the user here is what makes the check authoritative.
      const User = require('../models/User');
      const sessionUser = await User.findById(userId).select('+sessionVersion').lean();
      const currentSv = sessionUser ? Number(sessionUser.sessionVersion || 0) : 0;
      if (Number(decoded.sv || 0) !== currentSv) {
        throw new AppError('Selected workspace is no longer active. Please re-select.', 403);
      }
      const membership = await OrganizationMembership.findOne({
        _id: decoded.mid,
        userId,
      });
      if (membership && membership.status === MEMBERSHIP_STATUS.ACTIVE) {
        return membership;
      }
      // Revoked/stale workspace context -> fail closed.
      throw new AppError('Selected workspace is no longer active. Please re-select.', 403);
    }
  }

  const active = await OrganizationMembership.find({
    userId,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  if (active.length === 1) {
    return active[0];
  }
  if (active.length > 1) {
    throw new AppError('Multiple active memberships. A workspace must be selected.', 403);
  }
  return null;
}

/**
 * Load active BranchAssignments for a membership, optionally filtered to a
 * branch / service / counter scope.
 */
async function resolveBranchScope(membershipId, { branchId, serviceId, counterId } = {}) {
  const now = new Date();
  const query = {
    membershipId,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    $or: [
      { validFrom: null, validUntil: null },
      { validFrom: null, validUntil: { $gt: now } },
      { validFrom: { $lte: now }, validUntil: null },
      { validFrom: { $lte: now }, validUntil: { $gt: now } },
    ],
  };

  const assignments = await BranchAssignment.find(query).lean();

  const branches = assignments.map((a) => String(a.branchId));
  const services = [...new Set(assignments.flatMap((a) => (a.serviceIds || []).map(String)))];
  const counters = [...new Set(assignments.flatMap((a) => (a.counterIds || []).map(String)))];

  return { assignments, branches, services, counters };
}

/**
 * Assert that a target branch is within scope. `orgWide` grants all branches.
 */
function assertBranchInScope(scope, branchId) {
  if (!scope || scope.orgWide) return;

  const branches = Array.isArray(scope.branches) ? scope.branches.map(String) : [];
  if (branches.length === 0) {
    // A scopeless membership must never be treated as org-wide (BUG-12).
    throw new AppError('Your membership has no branch scope for this action', 403);
  }
  if (!branchId || !branches.includes(String(branchId))) {
    throw new AppError('You do not have access to this branch', 403);
  }
}

/**
 * Assert that a target counter is within the staff's assigned counter scope.
 * Only enforced when an explicit counter scope is present (staff assignments).
 */
function assertCounterInScope(scope, counterId) {
  if (scope && scope.counters && scope.counters.length > 0) {
    if (!counterId || !scope.counters.includes(String(counterId))) {
      throw new AppError('You do not have access to this counter', 403);
    }
  }
}

/**
 * Authoritative counter-scope check (Phase 2.2 §4/§5).
 *
 * A staff / branch-manager may operate a counter only when the counter is
 * explicitly in their assigned counter list OR the counter belongs to a branch
 * within their branch scope. Unknown / empty scope fails closed (deny). This
 * closes the gap where an empty counter list silently granted access.
 *
 * @param {object} scope - scope from buildMembershipScope
 * @param {string} counterId
 */
async function assertCounterAccess(scope, counterId) {
  if (!counterId) {
    throw new AppError('You do not have access to this counter', 403);
  }

  // Owner / ORG_WIDE manager: full org access.
  if (scope && scope.orgWide) {
    return;
  }

  const branches = (scope && scope.branches) || [];
  const counters = (scope && scope.counters) || [];

  // Explicitly assigned to this counter.
  if (counters.some((c) => String(c) === String(counterId))) {
    return;
  }

  // Fall back to branch scope: the counter must belong to an authorized branch.
  const counter = await Counter.findById(counterId).select('branchId').lean();
  if (!counter) {
    throw new AppError('You do not have access to this counter', 403);
  }

  if (branches.some((b) => String(b) === String(counter.branchId))) {
    return;
  }

  throw new AppError('You do not have access to this counter', 403);
}

/**
 * Build the scope descriptor attached to req.scope for a membership.
 */
async function buildMembershipScope(membership) {
  if (membership.role === 'ORGANIZATION_MANAGER' &&
    membership.managerScope === MANAGER_SCOPE.ORG_WIDE) {
    return { organizationId: membership.organizationId, branches: null, services: [], counters: [], orgWide: true };
  }

  if (membership.role === 'ORGANIZATION_OWNER') {
    return { organizationId: membership.organizationId, branches: null, services: [], counters: [], orgWide: true };
  }

  // Manager (SELECTED_BRANCHES), branch-manager, and staff derive branch scope
  // from active BranchAssignments (staff) or membership.branchIds (manager /
  // branch-manager).
  const scope = await resolveBranchScope(membership._id);
  let branches = [...new Set(scope.branches)];
  let services = scope.services;
  let counters = scope.counters;

  // Manager/branch-manager may also carry branchIds directly on the membership
  // (OR branch assignments) — union them, but never allow empty -> org-wide.
  if ((membership.branchIds || []).length > 0) {
    branches = [...new Set([...branches, ...membership.branchIds.map(String)])];
  }

  // Simplified architecture: a counter-only membership (created when an
  // organization admin provisions a counter with its own handler) has no
  // branch at all. The explicitly assigned counterIds are authoritative and
  // must be visible to counter-scope checks (assertCounterAccess / callNext /
  // socket counter rooms) without requiring a branch assignment.
  if ((membership.counterIds || []).length > 0) {
    counters = [...new Set([...counters.map(String), ...membership.counterIds.map(String)])];
  }

  return { organizationId: membership.organizationId, branches, services, counters, orgWide: false };
}

/**
 * List BranchAssignments within an organization/branch scope (Phase 2.6).
 * The caller (controller) must have already verified the user is authorized
 * for the requested organization/branch. Sanitizes references so no
 * internal-only fields leak.
 */
async function listBranchAssignments({ organizationId, branchId = null }) {
  const query = { organizationId };
  if (branchId) query.branchId = branchId;
  return BranchAssignment.find(query)
    .sort({ assignedAt: -1 })
    .populate('membershipId', 'userId role status')
    .populate('branchId', 'name code')
    .lean();
}

/**
 * Update permitted fields of an existing BranchAssignment. Only serviceIds,
 * counterIds, validFrom, validUntil are mutable here; branchId / membershipId /
 * organizationId are immutable (they define the assignment's identity and
 * scope). Re-validates integrity against the updated payload.
 */
async function updateBranchAssignment(assignmentId, payload, session = null) {
  const existing = await BranchAssignment.findById(assignmentId);
  if (!existing) {
    const err = new Error('Branch assignment not found');
    err.name = 'ValidationError';
    throw err;
  }

  const integrity = await validateBranchAssignmentIntegrity({
    membershipId: String(existing.membershipId),
    organizationId: String(existing.organizationId),
    branchId: String(existing.branchId),
    serviceIds: payload.serviceIds !== undefined ? payload.serviceIds : existing.serviceIds,
    counterIds: payload.counterIds !== undefined ? payload.counterIds : existing.counterIds,
    status: existing.status,
  });
  if (!integrity.ok) {
    const err = new Error(integrity.error);
    err.name = 'ValidationError';
    throw err;
  }

  if (payload.serviceIds !== undefined) existing.serviceIds = payload.serviceIds;
  if (payload.counterIds !== undefined) existing.counterIds = payload.counterIds;
  if (payload.validFrom !== undefined) existing.validFrom = payload.validFrom || null;
  if (payload.validUntil !== undefined) existing.validUntil = payload.validUntil || null;

  const saved = await existing.save();
  await notifySocketAccessChanged(existing.membershipId);
  return saved;
}

/**
 * After an assignment mutation, revalidate the affected user's live socket
 * subscriptions so any now-revoked private room is evicted immediately.
 * Non-fatal: socket revocation must never fail an assignment write.
 */
async function notifySocketAccessChanged(membershipId) {
  if (!membershipId) return;
  try {
    const { revokeForMembership } = require('./socketAccess.service');
    await revokeForMembership(membershipId);
  } catch (err) {
    // best-effort: log and continue
    console.warn('[Membership] socket-access revalidation skipped:', err.message);
  }
}

/**
 * Toggle an assignment ACTIVE/INACTIVE. Reactivation re-check that the parent
 * membership is ACTIVE (an inactive membership cannot host an active assignment).
 */
async function setBranchAssignmentStatus(assignmentId, status, session = null) {
  const existing = await BranchAssignment.findById(assignmentId);
  if (!existing) {
    const err = new Error('Branch assignment not found');
    err.name = 'ValidationError';
    throw err;
  }

  if (status === BRANCH_ASSIGNMENT_STATUS.ACTIVE) {
    const integrity = await validateBranchAssignmentIntegrity({
      membershipId: String(existing.membershipId),
      organizationId: String(existing.organizationId),
      branchId: String(existing.branchId),
      serviceIds: existing.serviceIds,
      counterIds: existing.counterIds,
      status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    });
    if (!integrity.ok) {
      const err = new Error(integrity.error);
      err.name = 'ValidationError';
      throw err;
    }
  }

  existing.status = status;
  const saved = await existing.save({ session });
  await notifySocketAccessChanged(existing.membershipId);
  return saved;
}

module.exports = {
  validateBranchAssignmentIntegrity,
  createBranchAssignment,
  listBranchAssignments,
  updateBranchAssignment,
  setBranchAssignmentStatus,
  signWorkspaceToken,
  verifyWorkspaceToken,
  listUserMemberships,
  resolveActiveMembership,
  resolveBranchScope,
  buildMembershipScope,
  assertBranchInScope,
  assertCounterInScope,
  assertCounterAccess,
  createMembership,
};
