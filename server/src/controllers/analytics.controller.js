const { getOverviewAnalytics } = require('../services/analytics.service');
const membershipService = require('../services/membership.service');
const { ApiResponse, AppError } = require('../utils/apiResponse');

/**
 * GET /api/analytics/overview
 * Retrieve real-time operational analytics for an organization
 */
const getOverview = async (req, res, next) => {
  try {
    const isPlatformAdmin =
      req.user.platformRole === 'SUPER_ADMIN' || req.user.role === 'SUPER_ADMIN';

    let organizationId =
      req.membership && req.membership.organizationId
        ? String(req.membership.organizationId)
        : req.user.organizationId
          ? String(req.user.organizationId)
          : null;

    if (!organizationId && !isPlatformAdmin) {
      const membership = await membershipService.resolveActiveMembership(req.user.id, {
        workspaceToken: req.headers['x-workspace'],
      });
      if (membership && membership.organizationId) {
        organizationId = String(membership.organizationId);
      }
    }

    if (!organizationId) {
      throw new AppError('Your organization was deleted or you are no longer assigned to an organization. Please contact a platform administrator.', 400);
    }

    // Tenant isolation: reject explicit cross-tenant query parameter regardless of rollout mode
    if (
      !isPlatformAdmin &&
      req.query.organizationId &&
      String(req.query.organizationId) !== organizationId
    ) {
      throw new AppError('You do not have access to resources from another organization.', 403);
    }

    const { branchId, date } = req.query;
    if (
      !isPlatformAdmin &&
      branchId &&
      req.scope &&
      !req.scope.orgWide &&
      (!req.scope.branches || !req.scope.branches.includes(String(branchId)))
    ) {
      throw new AppError('You do not have access to this branch.', 403);
    }

    const analytics = await getOverviewAnalytics(organizationId, { branchId, date });

    return ApiResponse.success(res, 200, 'Analytics retrieved successfully', analytics);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/analytics/branch/:branchId/overview
 * Branch-scoped operational analytics for branch managers. Scope is enforced
 * here (fail closed) using the active membership scope, independent of rollout
 * mode — the legacy authorize() guard would otherwise block membership roles.
 */
const getBranchOverview = async (req, res, next) => {
  try {
    const { branchId } = req.params;
    if (!req.scope || !req.membership) {
      throw new AppError('An active organization membership is required.', 403);
    }
    if (
      !req.scope.orgWide &&
      (!req.scope.branches || !req.scope.branches.includes(String(branchId)))
    ) {
      throw new AppError('You do not have access to this branch.', 403);
    }

    const organizationId = String(req.membership.organizationId);
    const analytics = await getOverviewAnalytics(organizationId, { branchId });
    return ApiResponse.success(res, 200, 'Branch analytics retrieved', analytics);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getOverview,
  getBranchOverview,
};

