const express = require('express');
const {
  createOrganization,
  listOrganizations,
  getOrganizationBySlug,
  getMyOrganization,
  updateOrganization,
  createBranch,
  listBranches,
  updateBranch,
} = require('../controllers/organization.controller');

const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { tenantGuard } = require('../middleware/tenant.middleware');
const { validate } = require('../middleware/validate.middleware');
const { ROLES } = require('../constants');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const {
  createOrganizationValidator,
  listOrganizationsValidator,
  updateOrganizationValidator,
  createBranchValidator,
  updateBranchValidator,
} = require('../validators/organization.validator');

const router = express.Router();

// Public routes
router.get('/', listOrganizationsValidator, validate, listOrganizations);
router.get('/slug/:slug', getOrganizationBySlug);
router.get('/:id/branches', listBranches);

// Protected tenant routes
router.post(
  '/',
  authenticate,
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  createOrganizationValidator,
  validate,
  createOrganization
);

router.get(
  '/my',
  authenticate,
  membershipGuard(PERMISSIONS.ORG_VIEW),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  getMyOrganization
);

router.put(
  '/:id',
  authenticate,
  membershipGuard(PERMISSIONS.ORG_UPDATE_SETTINGS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  tenantGuard({ paramName: 'id' }),
  updateOrganizationValidator,
  validate,
  updateOrganization
);

// Branch management
router.post(
  '/:id/branches',
  authenticate,
  membershipGuard(PERMISSIONS.ORG_MANAGE_BRANCHES),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  tenantGuard({ paramName: 'id' }),
  createBranchValidator,
  validate,
  createBranch
);

router.put(
  '/:id/branches/:branchId',
  authenticate,
  membershipGuard(PERMISSIONS.ORG_MANAGE_BRANCHES),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  tenantGuard({ paramName: 'id' }),
  updateBranchValidator,
  validate,
  updateBranch
);

module.exports = router;
