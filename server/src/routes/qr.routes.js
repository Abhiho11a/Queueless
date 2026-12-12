const express = require('express');
const { getServiceQR, getBranchQR } = require('../controllers/qr.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { membershipGuard } = require('../middleware/membership.middleware');
const { validate } = require('../middleware/validate.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const { ROLES } = require('../constants');
const { serviceQrValidator, branchQrValidator } = require('../validators/qr.validator');

const router = express.Router();

// QR generation produces printable tenant assets and must never be anonymous:
// anyone could otherwise mint a QR for any service (BUG-04). The membership
// guard enforces the qr:generate permission/scope; the service layer then
// re-checks organization + branch ownership against the actual resource.
router.use(authenticate);

router.get(
  '/service/:serviceId',
  membershipGuard(PERMISSIONS.QR_GENERATE),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  serviceQrValidator,
  validate,
  getServiceQR
);

router.get(
  '/branch/:branchId',
  membershipGuard(PERMISSIONS.QR_GENERATE),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  branchQrValidator,
  validate,
  getBranchQR
);

module.exports = router;
