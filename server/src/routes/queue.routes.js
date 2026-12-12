const express = require('express');
const {
  joinQueue,
  callNext,
  updateStatus,
  trackEntry,
  listWaiting,
  recall,
  cancelTicket,
  completeTicket,
  myHistory,
} = require('../controllers/queue.controller');

const { authenticate, optionalAuthenticate } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/rbac.middleware');
const { validate } = require('../middleware/validate.middleware');
const { ROLES } = require('../constants');
const {
  joinQueueValidator,
  callNextValidator,
  updateStatusValidator,
} = require('../validators/queue.validator');
const { bookingLimiter } = require('../middleware/rateLimit.middleware');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');

const router = express.Router();

// Public / Customer routes (Optional auth allowed via token header)
router.post('/join', bookingLimiter, optionalAuthenticate, joinQueueValidator, validate, joinQueue);
// Track: optional auth + secure capability token (see controller)
router.get('/entries/:entryId/track', optionalAuthenticate, trackEntry);
// Cancel: optional auth (JWT for customers / capability token for guests); ownership enforced in controller/service
router.post('/entries/:entryId/cancel', optionalAuthenticate, bookingLimiter, cancelTicket);
// Customer self-complete (called/in-service): ownership enforced in controller/service
router.post('/entries/:entryId/complete', optionalAuthenticate, bookingLimiter, completeTicket);

// Protected Staff / Admin operational routes.
// The membership guard is layered ahead of the legacy role guard: in LEGACY /
// SHADOW mode it is a non-blocking scope-enrichment pass; in ENFORCED mode it
// becomes authoritative (missing/inactive membership or out-of-scope resource →
// 403). Legacy authorize() remains for backward compatibility during rollout.
router.use(authenticate);

router.get(
  '/waiting',
  membershipGuard(PERMISSIONS.QUEUE_VIEW_WAITING),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  listWaiting
);

router.post(
  '/call-next',
  membershipGuard(PERMISSIONS.QUEUE_CALL_NEXT),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  callNextValidator,
  validate,
  callNext
);

router.post(
  '/entries/:entryId/recall',
  membershipGuard(PERMISSIONS.QUEUE_RECALL),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  recall
);

router.patch(
  '/entries/:entryId/status',
  membershipGuard(PERMISSIONS.QUEUE_START_SERVICE),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  updateStatusValidator,
  validate,
  updateStatus
);

// Staff's own processing history (Phase 2.6).
router.get(
  '/my-history',
  membershipGuard(PERMISSIONS.QUEUE_VIEW_WAITING),
  authorize(ROLES.STAFF, ROLES.ORGANIZATION_ADMIN, ROLES.SUPER_ADMIN),
  myHistory
);

module.exports = router;
