const express = require('express');
const {
  register,
  login,
  getMe,
  updateProfile,
  activateSuperAdmin,
  getPlatformStats,
  logout,
  changePassword,
} = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { ROLES } = require('../constants');
const {
  registerValidator,
  loginValidator,
  updateProfileValidator,
  superAdminActivateValidator,
  changePasswordValidator,
} = require('../validators/auth.validator');
const { strictLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

// Public routes (stricter rate limit to blunt brute-force / spam)
router.post('/register', strictLimiter, registerValidator, validate, register);
router.post('/login', strictLimiter, loginValidator, validate, login);
router.post('/super-admin/activate', strictLimiter, superAdminActivateValidator, validate, activateSuperAdmin);

// Protected routes
router.get('/me', authenticate, getMe);
router.put('/profile', authenticate, updateProfileValidator, validate, updateProfile);
router.post('/logout', authenticate, logout);
router.post(
  '/change-password',
  strictLimiter,
  authenticate,
  changePasswordValidator,
  validate,
  changePassword
);

// Platform-wide stats (Super Admin only)
router.get('/platform/stats', authenticate, authorize(ROLES.SUPER_ADMIN), getPlatformStats);

module.exports = router;
