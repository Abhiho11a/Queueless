const express = require('express');
const {
  getSlots,
  book,
  checkIn,
  staffCheckIn,
  confirm,
  noShow,
  cancel,
  getMyAppointments,
  getMyAppointment,
  listDeskAppointments,
} = require('../controllers/appointment.controller');

const { authenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const { ROLES } = require('../constants');
const {
  getSlotsValidator,
  bookAppointmentValidator,
  appointmentIdValidator,
  deskAppointmentsValidator,
} = require('../validators/appointment.validator');

const router = express.Router();

// Public slot computation
router.get('/slots', getSlotsValidator, validate, getSlots);

// Protected customer routes
router.use(authenticate);
router.post('/book', authorize(ROLES.CUSTOMER), bookAppointmentValidator, validate, book);
router.get('/my', authorize(ROLES.CUSTOMER), getMyAppointments);
router.get('/my/:id', authorize(ROLES.CUSTOMER), appointmentIdValidator, validate, getMyAppointment);
router.post('/:id/check-in', authorize(ROLES.CUSTOMER), appointmentIdValidator, validate, checkIn);
router.patch('/:id/cancel', authorize(ROLES.CUSTOMER), appointmentIdValidator, validate, cancel);

// Staff / branch-manager desk view (membership-scoped)
const staffRoles = [ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN];
router.get(
  '/desk',
  membershipGuard(PERMISSIONS.APPOINTMENT_VIEW),
  authorize(...staffRoles),
  deskAppointmentsValidator,
  validate,
  listDeskAppointments
);
router.patch(
  '/desk/:id/confirm',
  membershipGuard(PERMISSIONS.APPOINTMENT_OPERATIONAL_ACTION),
  authorize(...staffRoles),
  appointmentIdValidator,
  validate,
  confirm
);
router.post(
  '/desk/:id/check-in',
  membershipGuard(PERMISSIONS.APPOINTMENT_OPERATIONAL_ACTION),
  authorize(...staffRoles),
  appointmentIdValidator,
  validate,
  staffCheckIn
);
router.patch(
  '/desk/:id/no-show',
  membershipGuard(PERMISSIONS.APPOINTMENT_OPERATIONAL_ACTION),
  authorize(...staffRoles),
  appointmentIdValidator,
  validate,
  noShow
);

module.exports = router;
