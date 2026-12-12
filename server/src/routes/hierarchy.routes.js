const express = require('express');
const {
  listDepartmentBranches,
  createDepartment,
  listDepartments,
  createService,
  updateServiceAppointmentSettings,
  listServices,
  createCounter,
  listCounters,
  updateCounterStatus,
  updateCounter,
  deleteCounter,
  getServiceLiveStats,
  getCounterLiveStats,
} = require('../controllers/hierarchy.controller');

const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { tenantGuard } = require('../middleware/tenant.middleware');
const { validate } = require('../middleware/validate.middleware');
const { ROLES } = require('../constants');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const {
  createDepartmentValidator,
  createServiceValidator,
  updateServiceAppointmentSettingsValidator,
  createCounterValidator,
  updateCounterValidator,
} = require('../validators/hierarchy.validator');

const router = express.Router();

// Public / Customer Counter discovery routes (Simplified Architecture)
router.get('/public/:orgId/counters', listCounters);
router.get('/public/counters/:counterId/live-stats', getCounterLiveStats);

// Legacy public service discovery routes (preserved for backward compatibility)
router.get('/public/services/:serviceId/live-stats', getServiceLiveStats);
router.get('/public/:orgId/services', listServices);
router.get('/public/:orgId/departments', listDepartments);


// Protected Org Admin / Staff management routes
router.use(authenticate);

// Counter management (Simplified Architecture: Organization → Counter)
router.post(
  '/counters',
  membershipGuard(PERMISSIONS.ORG_MANAGE_COUNTERS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  createCounterValidator,
  validate,
  createCounter
);
router.get('/counters', listCounters);
router.put(
  '/counters/:counterId',
  membershipGuard(PERMISSIONS.ORG_MANAGE_COUNTERS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  updateCounterValidator,
  validate,
  updateCounter
);
router.patch(
  '/counters/:counterId/status',
  membershipGuard(PERMISSIONS.QUEUE_CHANGE_COUNTER_STATUS),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  updateCounterStatus
);
router.delete(
  '/counters/:counterId',
  membershipGuard(PERMISSIONS.ORG_MANAGE_COUNTERS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  deleteCounter
);

// Legacy department/service management routes (preserved for backward compatibility)
router.get(
  '/branches',
  membershipGuard(PERMISSIONS.ORG_MANAGE_DEPARTMENTS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  listDepartmentBranches
);

router.post(
  '/departments',
  membershipGuard(PERMISSIONS.ORG_MANAGE_DEPARTMENTS),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  createDepartmentValidator,
  validate,
  createDepartment
);
router.get(
  '/departments',
  membershipGuard(PERMISSIONS.ORG_VIEW),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  listDepartments
);

router.post(
  '/services',
  membershipGuard(PERMISSIONS.ORG_MANAGE_SERVICES),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  createServiceValidator,
  validate,
  createService
);
router.patch(
  '/services/:serviceId/appointment-settings',
  membershipGuard(PERMISSIONS.APPOINTMENT_MANAGE_CONFIG),
  authorize(ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  updateServiceAppointmentSettingsValidator,
  validate,
  updateServiceAppointmentSettings
);
router.get('/services', listServices);

module.exports = router;
