const jwt = require('jsonwebtoken');
const User = require('../models/User');
const config = require('../config/environment');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * Authentication Middleware
 * Verifies JWT token from Authorization header and attaches user to request.
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return ApiResponse.error(res, 401, 'Access denied. No authentication token provided.');
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
      return ApiResponse.error(res, 401, 'Access denied. Invalid token format.');
    }

    // Verify token
    const decoded = jwt.verify(token, config.JWT_SECRET);

    // Verify user still exists and is active
    const user = await User.findById(decoded.id).select('+sessionVersion');
    if (!user) {
      return ApiResponse.error(res, 401, 'The user associated with this token no longer exists.');
    }
    if (Number(decoded.sv || 0) !== Number(user.sessionVersion || 0)) {
      return ApiResponse.error(res, 401, 'This session has been revoked. Please log in again.');
    }

    if (user.status !== 'ACTIVE') {
      return ApiResponse.error(res, 403, 'Your account has been deactivated. Please contact support.');
    }

    if (user.mustChangePassword) {
      const requestPath = req.originalUrl.split('?')[0].replace(/\/+$/, '');
      const allowedDuringPasswordChange =
        (req.method === 'POST' && requestPath === '/api/auth/change-password') ||
        (req.method === 'POST' && requestPath === '/api/auth/logout') ||
        (req.method === 'GET' && requestPath === '/api/auth/me');
      if (!allowedDuringPasswordChange) {
        return ApiResponse.error(
          res,
          403,
          'You must change your initial password before accessing this resource.'
        );
      }
    }

    // Attach user info to request for downstream middleware/controllers
    req.user = {
      id: user._id.toString(),
      role: user.role,
      platformRole: user.platformRole || (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER'),
      organizationId: user.organizationId ? user.organizationId.toString() : null,
      assignedBranchId: user.assignedBranchId ? user.assignedBranchId.toString() : null,
      name: user.name,
      email: user.email,
    };

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return ApiResponse.error(res, 401, 'Invalid authentication token. Please log in again.');
    }
    if (error.name === 'TokenExpiredError') {
      return ApiResponse.error(res, 401, 'Authentication token has expired. Please log in again.');
    }
    next(error);
  }
};

/**
 * Optional Authentication Middleware
 * If Authorization header is present, attaches user to request. If absent, proceeds as guest.
 */
const optionalAuthenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.split(' ')[1];
    if (!token) return next();

    const decoded = jwt.verify(token, config.JWT_SECRET);
    const user = await User.findById(decoded.id).select('+sessionVersion');
    if (user && user.status === 'ACTIVE') {
      if (Number(decoded.sv || 0) !== Number(user.sessionVersion || 0)) {
        return next();
      }
      req.user = {
        id: user._id.toString(),
        role: user.role,
        platformRole: user.platformRole || (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER'),
        organizationId: user.organizationId ? user.organizationId.toString() : null,
        assignedBranchId: user.assignedBranchId ? user.assignedBranchId.toString() : null,
        name: user.name,
        email: user.email,
      };
    }
    next();
  } catch (error) {
    // For optional auth, don't fail guest requests if token is expired/invalid; proceed unauthenticated
    next();
  }
};

module.exports = { authenticate, optionalAuthenticate };
