const express = require('express');
const {
  createOrganizationWithOwner,
  provisionOrganizationWithAdmin,
} = require('../controllers/superAdmin.controller');
const {
  overview,
  listOrganizations,
  getOrganization,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUser,
  listAudits,
  deleteOrganization,
  deleteUser,
} = require('../controllers/platform.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePlatformAdmin } = require('../middleware/membership.middleware');
const { validate } = require('../middleware/validate.middleware');
const { strictLimiter } = require('../middleware/rateLimit.middleware');
const {
  createOrganizationWithOwnerValidator,
} = require('../validators/superAdmin.validator');
const {
  provisionOrganizationWithAdminValidator,
} = require('../validators/provisioning.validator');

const router = express.Router();

// Only authenticated SUPER_ADMIN users may create organizations + owner invites.
router.post(
  '/organizations',
  authenticate,
  requirePlatformAdmin,
  strictLimiter,
  createOrganizationWithOwnerValidator,
  validate,
  createOrganizationWithOwner
);

// Only authenticated SUPER_ADMIN users may provision an organization + admin account.
router.post(
  '/organizations/provision',
  authenticate,
  requirePlatformAdmin,
  strictLimiter,
  provisionOrganizationWithAdminValidator,
  validate,
  provisionOrganizationWithAdmin
);

// ── Platform workspace (Phase 2.4) ────────────────────────────────────────
// All routes are SUPER_ADMIN-only. The existing membership-guarded invitation
// routes cannot serve a platform admin (no organization membership), so the
// workspace uses these explicit platform endpoints.
router.get('/overview', authenticate, requirePlatformAdmin, overview);
router.get('/organizations', authenticate, requirePlatformAdmin, listOrganizations);
router.get('/organizations/:id', authenticate, requirePlatformAdmin, getOrganization);
router.delete('/organizations/:id', authenticate, requirePlatformAdmin, strictLimiter, deleteOrganization);
router.get('/invitations', authenticate, requirePlatformAdmin, listInvitations);
router.post('/invitations/:id/resend', authenticate, requirePlatformAdmin, strictLimiter, resendInvitation);
router.post('/invitations/:id/revoke', authenticate, requirePlatformAdmin, strictLimiter, revokeInvitation);
router.get('/users', authenticate, requirePlatformAdmin, listUsers);
router.get('/users/:id', authenticate, requirePlatformAdmin, getUser);
router.delete('/users/:id', authenticate, requirePlatformAdmin, strictLimiter, deleteUser);
router.get('/audits', authenticate, requirePlatformAdmin, listAudits);

module.exports = router;
