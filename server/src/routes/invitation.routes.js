const express = require('express');
const {
  createInvitation,
  listInvitations,
  acceptInvitation,
  resendInvitation,
  revokeInvitation,
} = require('../controllers/invitation.controller');
const {
  authenticate,
  optionalAuthenticate,
} = require('../middleware/auth.middleware');
const { membershipGuard } = require('../middleware/membership.middleware');
const { validate } = require('../middleware/validate.middleware');
const { strictLimiter } = require('../middleware/rateLimit.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const {
  createInvitationValidator,
  acceptInvitationValidator,
  invitationIdValidator,
} = require('../validators/invitation.validator');

const router = express.Router();

// Accept is token-gated; authentication is optional (existing-account path).
router.post(
  '/accept',
  optionalAuthenticate,
  strictLimiter,
  acceptInvitationValidator,
  validate,
  acceptInvitation
);

// Membership-scoped invitation management within the authenticated organization.
router.post(
  '/',
  authenticate,
  membershipGuard(PERMISSIONS.TEAM_INVITE),
  createInvitationValidator,
  validate,
  createInvitation
);

router.get(
  '/',
  authenticate,
  membershipGuard(PERMISSIONS.TEAM_INVITE),
  listInvitations
);

router.post(
  '/:id/resend',
  authenticate,
  membershipGuard(PERMISSIONS.TEAM_INVITE),
  strictLimiter,
  invitationIdValidator,
  validate,
  resendInvitation
);

router.post(
  '/:id/revoke',
  authenticate,
  membershipGuard(PERMISSIONS.TEAM_INVITE),
  invitationIdValidator,
  validate,
  revokeInvitation
);

module.exports = router;
