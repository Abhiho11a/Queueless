const { ApiResponse } = require('../utils/apiResponse');

/**
 * Role-Based Access Control Middleware
 * Restricts access to routes based on user roles.
 *
 * Usage: authorize(ROLES.SUPER_ADMIN, ROLES.ORGANIZATION_ADMIN)
 *
 * @param  {...string} allowedRoles - Roles permitted to access this route
 */
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return ApiResponse.error(res, 401, 'Authentication is required to access this resource.');
    }

    // If an upstream membershipGuard already verified an active membership (or
    // platform admin scope) for this route's canonical permission, honor that
    // authoritative decision rather than rejecting on a legacy User.role value.
    if (req.membershipAuthorized || (req.scope && req.scope.platform)) {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      console.warn(
        `[RBAC] Access denied: User ${req.user.email} (${req.user.role}) attempted to access route requiring [${allowedRoles.join(', ')}]`
      );
      return ApiResponse.error(
        res,
        403,
        'You do not have permission to perform this action.'
      );
    }

    next();
  };
};

module.exports = { authorize };
