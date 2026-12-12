const express = require('express');
const { listStaff, createStaff, deleteStaff } = require('../controllers/staff.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { ROLES } = require('../constants');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');

const router = express.Router();

// Protected Organization Admin and Super Admin routes. The membership guard
// runs BEFORE the legacy authorize() check (BUG-17): authorize() honors an
// upstream membership-authorized decision, so membership-only owners /
// managers (whose legacy User.role may be CUSTOMER/STAFF) are not rejected
// before membership authorization can pass them.
router.use(authenticate);

router.get(
  '/',
  membershipGuard(PERMISSIONS.TEAM_VIEW_MEMBERS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  listStaff
);
router.post(
  '/',
  membershipGuard(PERMISSIONS.TEAM_MANAGE_MEMBERSHIP_STATUS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  createStaff
);
router.delete(
  '/:id',
  membershipGuard(PERMISSIONS.TEAM_MANAGE_MEMBERSHIP_STATUS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  deleteStaff
);

module.exports = router;
