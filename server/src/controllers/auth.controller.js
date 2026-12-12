const authService = require('../services/auth.service');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * POST /api/auth/register
 * Public - Register a new customer account
 */
const register = async (req, res, next) => {
  try {
    const { name, email, password, phone, role } = req.body;
    const result = await authService.registerUser({ name, email, password, phone, role });

    console.log(`[Auth] New user registered: ${email} (${result.user.role})`);

    return ApiResponse.created(res, 'Account created successfully', result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/login
 * Public - Authenticate user
 */
const login = async (req, res, next) => {
  try {
    const { email, password, role } = req.body;
    const result = await authService.loginUser({ email, password, role });

    console.log(`[Auth] User logged in: ${email} (${result.user.role})`);

    return ApiResponse.success(res, 200, 'Login successful', {
      user: result.user,
      token: result.token,
      mustChangePassword: result.mustChangePassword,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/change-password
 * Protected - Change the authenticated user's password.
 * Required on first login when mustChangePassword is true.
 */
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const result = await authService.changePassword({
      userId: req.user.id,
      currentPassword,
      newPassword,
    });
    return ApiResponse.success(res, 200, 'Password changed successfully', {
      user: result.user,
      token: result.token,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/auth/me
 * Protected - Get current authenticated user profile
 */
const getMe = async (req, res, next) => {
  try {
    const user = await authService.getUserById(req.user.id);
    return ApiResponse.success(res, 200, 'User profile retrieved', { user });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/auth/profile
 * Protected - Update own profile (name, phone)
 */
const updateProfile = async (req, res, next) => {
  try {
    const user = await authService.updateUserProfile(req.user.id, req.body);
    return ApiResponse.success(res, 200, 'Profile updated successfully', { user });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/auth/platform/stats
 * Protected (Super Admin) - Platform-wide user statistics
 */
const getPlatformStats = async (req, res, next) => {
  try {
    const User = require('../models/User');
    const [totalUsers, orgAdmins, staff, customers] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ role: 'ORGANIZATION_ADMIN' }),
      User.countDocuments({ role: 'STAFF' }),
      User.countDocuments({ role: 'CUSTOMER' }),
    ]);
    return ApiResponse.success(res, 200, 'Platform statistics retrieved', {
      totalUsers,
      orgAdmins,
      staff,
      customers,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/super-admin/activate
 * Public (token-gated) - Complete initial Super Admin setup
 */
const activateSuperAdmin = async (req, res, next) => {
  try {
    const { email, token, name, password } = req.body;
    const result = await authService.activateSuperAdmin({ email, token, name, password });
    return ApiResponse.success(res, 200, 'Super Admin account activated successfully', result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/logout
 * Revoke the current user's JWT session set.
 */
const logout = async (req, res, next) => {
  try {
    const result = await authService.revokeUserSessions(req.user.id);
    return ApiResponse.success(res, 200, 'Logged out successfully', result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
  getPlatformStats,
  activateSuperAdmin,
  logout,
  changePassword,
};
