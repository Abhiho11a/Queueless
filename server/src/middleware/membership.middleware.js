/**
 * Centralized membership-based authorization middleware (Phase 2.2).
 *
 * Implements the frozen Phase 2.0 D5 authorization sequence:
 *   1. authenticate            -> resolves User (done by auth.middleware).
 *   2. resolveWorkspace        -> selected active membership (signed context or
 *                                 the single active membership).
 *   3. platform SUPER_ADMIN    -> authorize if the route is platform-scoped.
 *   4. else require ACTIVE membership + target organizationId.
 *   5. resolveTargetOrg         -> derived from the ACTUAL resource.
 *   6. validate membership org == target org; org not SUSPENDED/ARCHIVED.
 *   7. validate role vs required permission (permission matrix).
 *   8. branch scope check when branch-scoped.
 *   9. service/counter scope check.
 *   10. attach req.membership / req.scope / req.tenantId.
 *
 * Rollout: behavior depends on config.MEMBERSHIP_AUTH_MODE:
 *   - LEGACY   : attach scope when a membership exists, but NEVER block on a
 *                missing membership (legacy role/tenant checks remain the
 *                decider). Required for pre-backfill compatibility.
 *   - SHADOW   : same decisions as LEGACY; logs the membership-based outcome.
 *   - ENFORCED : membership authorization is authoritative; a missing/inactive
 *                membership or out-of-scope resource is rejected with 403.
 */

const { ApiResponse, AppError } = require('../utils/apiResponse');
const config = require('../config/environment');
const User = require('../models/User');
const { Organization } = require('../models/Organization');
const { assertBranchInScope, assertCounterAccess } = require('../services/membership.service');
const { hasPermission, permissionsForPlatformRole } = require('../policies/permissions');

const isEnforced = () => config.MEMBERSHIP_AUTH_MODE === 'ENFORCED';
const isShadow = () => config.MEMBERSHIP_AUTH_MODE === 'SHADOW';

/**
 * Resolve the target organizationId from the ACTUAL request resource. Never
 * trusts a bare client-supplied organizationId as proof of authorization —
 * it only identifies WHICH resource the client claims to touch; access is then
 * verified against the membership.
 */
function resolveTargetOrgId(req) {
  return (
    req.params.organizationId ||
    req.params.tenantId ||
    req.query.organizationId ||
    req.body.organizationId ||
    (req.membership ? req.membership.organizationId : null) ||
    null
  );
}

/**
 * membershipGuard(permission, options)
 * @param {string} permission - canonical permission from permissions.js
 * @param {object} [options]
 * @param {string} [options.platform] - 'required' to restrict to platform users
 */
const membershipGuard = (permission, options = {}) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return ApiResponse.error(res, 401, 'Authentication is required to access this resource.');
      }

      // Step 3 — Platform role short-circuit.
      const user = await User.findById(req.user.id).select('platformRole role status');
      const isPlatformAdmin = user && User.isPlatformAdmin(user);

      if (isPlatformAdmin) {
        const allowed = permissionsForPlatformRole('SUPER_ADMIN').includes(permission);
        if (allowed) {
          req.membership = null;
          req.scope = { organizationId: null, branches: null, services: [], counters: [], platform: true };
          req.tenantId = null;
          return next();
        }
        if (isEnforced() || isShadow()) {
          if (isShadow()) console.warn(`[Membership][SHADOW] Platform admin ${req.user.email} DENIED ${permission}`);
          if (isEnforced()) return ApiResponse.error(res, 403, 'You do not have permission to perform this action.');
        }
        return ApiResponse.error(res, 403, 'You do not have permission to perform this action.');
      }

      // Step 2 / 4 — Resolve active membership (workspace context or single).
      const membershipService = require('../services/membership.service');
      let membership = null;
      try {
        membership = await membershipService.resolveActiveMembership(req.user.id, {
          workspaceToken: req.headers['x-workspace'],
        });
      } catch (err) {
        if (err instanceof AppError) {
          return ApiResponse.error(res, err.statusCode, err.message);
        }
        throw err;
      }

      if (!membership) {
        if (isEnforced()) {
          return ApiResponse.error(res, 403, 'You do not have an active membership for this organization.');
        }
        // LEGACY/SHADOW: no membership -> let legacy role/tenant auth decide.
        if (isShadow()) console.warn(`[Membership][SHADOW] No active membership for user ${req.user.email}; falling back to legacy auth`);
        return next();
      }

      // Step 6 — Organization availability.
      const targetOrgId = resolveTargetOrgId(req);
      if (targetOrgId && String(membership.organizationId) !== String(targetOrgId)) {
        if (isEnforced()) {
          return ApiResponse.error(res, 403, 'You do not have access to resources from another organization.');
        }
        if (isShadow()) console.warn(`[Membership][SHADOW] Org mismatch for ${req.user.email}`);
      }

      const org = await Organization.findById(membership.organizationId).select('status').lean();
      if (org && ['SUSPENDED', 'ARCHIVED', 'INACTIVE', 'PENDING_OWNER_ACTIVATION'].includes(org.status)) {
        if (isEnforced()) {
          return ApiResponse.error(res, 403, 'This organization is not active.');
        }
      }
      // ONBOARDING organizations may configure org/team/hierarchy/analytics,
      // whereas queue/appointment operations require ACTIVE status.
      const isOperationalPermission =
        permission.startsWith('queue:') || permission.startsWith('appointment:');
      if (org && org.status !== 'ACTIVE' && (org.status !== 'ONBOARDING' || isOperationalPermission) && isEnforced()) {
        return ApiResponse.error(res, 403, 'This organization is not active.');
      }

      // Step 7 — Permission check.
      const membershipPerms = require('../policies/permissions').permissionsForMembershipRole(membership.role);
      const permGranted = hasPermission(membershipPerms, permission);
      if (!permGranted) {
        if (isEnforced()) {
          return ApiResponse.error(res, 403, 'You do not have permission to perform this action.');
        }
        if (isShadow()) console.warn(`[Membership][SHADOW] User ${req.user.email} lacks ${permission}`);
      }

      // Step 8/9 — Scope resolution.
      const scope = await membershipService.buildMembershipScope(membership);

      // Branch scope enforcement (only when a concrete branch is targeted).
      const branchId = req.params.branchId || req.body.branchId || req.query.branchId || null;
      let scopeOk = true;
      if (branchId && !scope.orgWide) {
        try {
          assertBranchInScope(scope, branchId);
        } catch (err) {
          scopeOk = false;
          if (isEnforced()) return ApiResponse.error(res, 403, err.message);
          if (isShadow()) console.warn(`[Membership][SHADOW] Branch out of scope for ${req.user.email}`);
        }
      }

      // Counter scope enforcement (staff operational operations). Uses the
      // authoritative check (assigned counters OR branch scope; fail closed).
      const counterId = req.body.counterId || req.params.counterId || null;
      if (counterId) {
        try {
          await assertCounterAccess(scope, counterId);
        } catch (err) {
          scopeOk = false;
          if (isEnforced()) return ApiResponse.error(res, 403, err.message);
          if (isShadow()) console.warn(`[Membership][SHADOW] Counter out of scope for ${req.user.email}`);
        }
      }

      // Step 10 — Attach context.
      req.membership = membership;
      req.scope = scope;
      req.tenantId = String(membership.organizationId);
      const orgAvailable = !org || org.status === 'ACTIVE' || (org.status === 'ONBOARDING' && !isOperationalPermission);
      req.membershipAuthorized = Boolean(permGranted && scopeOk && orgAvailable);

      return next();
    } catch (err) {
      return next(err);
    }
  };
};

/**
 * Require a platform SUPER_ADMIN. Used on platform-scoped routes.
 */
const requirePlatformAdmin = async (req, res, next) => {
  try {
    if (!req.user) {
      return ApiResponse.error(res, 401, 'Authentication is required to access this resource.');
    }
    const user = await User.findById(req.user.id).select('platformRole role status');
    if (!user || !User.isPlatformAdmin(user)) {
      return ApiResponse.error(res, 403, 'You do not have permission to perform this action.');
    }
    req.membership = null;
    req.scope = { organizationId: null, branches: null, services: [], counters: [], platform: true };
    req.tenantId = null;
    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Assert the current request (which must have passed membershipGuard) is
 * operating within a specific organization. Fail closed in ENFORCED mode.
 */
const assertOrgInScope = (req, organizationId) => {
  if (!organizationId) return;
  if (req.scope && req.scope.platform) return;
  const membershipOrg = req.membership ? String(req.membership.organizationId) : null;
  if (membershipOrg && String(organizationId) !== membershipOrg) {
    if (isEnforced()) {
      throw new AppError('You do not have access to resources from another organization.', 403);
    }
  }
};

module.exports = {
  membershipGuard,
  requirePlatformAdmin,
  assertOrgInScope,
};
