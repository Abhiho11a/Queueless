const express = require('express');
const { getOverview, getBranchOverview } = require('../controllers/analytics.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { ROLES } = require('../constants');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');

const router = express.Router();

// Protected Organization Admin and Super Admin analytics routes
router.use(authenticate);

// Membership-native analytics routes must be declared BEFORE the legacy
// authorize() guard (BUG-17): authorize() honors an upstream
// membership-authorized decision, so membership-only owners/managers are
// not rejected on their legacy User.role before membership authorization.
router.get('/branch/:branchId/overview', membershipGuard(PERMISSIONS.ANALYTICS_BRANCH), getBranchOverview);

router.get(
  '/overview',
  membershipGuard(PERMISSIONS.ANALYTICS_ORG),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  getOverview
);

module.exports = router;
