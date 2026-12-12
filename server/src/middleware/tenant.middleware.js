const { ApiResponse } = require('../utils/apiResponse');
const { ROLES } = require('../constants');

/**
 * Tenant Isolation Middleware Factory
 * Ensures users can only access resources belonging to their own organization.
 *
 * @param {object} [options]
 * @param {string} [options.paramName] - Optional route param name specifying targeted organizationId (e.g. 'id' or 'organizationId')
 */
const tenantGuard = (options = {}) => {
  return (req, res, next) => {
    if (!req.user) {
      return ApiResponse.error(res, 401, 'Authentication is required.');
    }

    // Super admins can access all tenants
    if (req.user.role === ROLES.SUPER_ADMIN || req.user.platformRole === 'SUPER_ADMIN' || (req.scope && req.scope.platform)) {
      return next();
    }

    // Resolve the target organization ID from request params, query, or body
    const paramKey = options.paramName || 'organizationId';
    const targetOrgId =
      req.params[paramKey] ||
      req.params.organizationId ||
      req.query.organizationId ||
      req.body.organizationId ||
      null;

    const userOrgId = req.membership?.organizationId
      ? req.membership.organizationId.toString()
      : (req.user.organizationId ? req.user.organizationId.toString() : null);

    // If a target org is specified, the caller must have an org and it must
    // match. A caller with no org (e.g. scopeless staff) fails closed (BUG-12).
    if (targetOrgId && (!userOrgId || targetOrgId.toString() !== userOrgId)) {
      console.warn(
        `[Tenant] Cross-tenant access blocked: User ${req.user.email} (org: ${userOrgId}) tried to access org: ${targetOrgId}`
      );
      return ApiResponse.error(
        res,
        403,
        'You do not have permission to access resources from another organization.'
      );
    }

    // Inject the user's organization ID into the request for service layer usage
    req.tenantId = userOrgId || (targetOrgId ? targetOrgId.toString() : null);

    next();
  };
};

module.exports = { tenantGuard };
