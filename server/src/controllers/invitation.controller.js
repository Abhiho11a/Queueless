const invitationService = require('../services/invitation.service');
const { ApiResponse } = require('../utils/apiResponse');
const { AppError } = require('../utils/apiResponse');

/**
 * POST /api/invitations — create an invitation within the authenticated
 * membership's organization/scope. Authorization is fully server-side: the
 * target organization is taken from the authenticated membership (req.tenantId
 * / req.membership), never from client-supplied fields.
 */
const createInvitation = async (req, res, next) => {
  try {
    if (!req.membership) {
      throw new AppError('You do not have an active membership for this organization', 403);
    }
    const result = await invitationService.createInvitation({
      actorMembership: req.membership,
      actorScope: req.scope,
      payload: req.body,
    });
    return ApiResponse.created(res, 'Invitation created', result);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/invitations — list invitations the authenticated membership may see.
 */
const listInvitations = async (req, res, next) => {
  try {
    if (!req.membership) {
      throw new AppError('You do not have an active membership for this organization', 403);
    }
    const invitations = await invitationService.listInvitations(req.membership, req.scope);
    return ApiResponse.success(res, 200, 'Invitations retrieved', { invitations });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/invitations/accept — accept an invitation. Supports both existing
 * accounts (authenticated) and new accounts (registration). Membership is
 * optional; the user identity is attached by optionalAuthenticate when present.
 */
const acceptInvitation = async (req, res, next) => {
  try {
    const result = await invitationService.acceptInvitation({
      token: req.body.token,
      authenticatedUser: req.user || null,
      registration: req.body.registration || null,
    });
    return ApiResponse.success(res, 200, 'Invitation accepted', result);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/invitations/:id/resend — reissue a pending invitation.
 */
const resendInvitation = async (req, res, next) => {
  try {
    const result = await invitationService.resendInvitation({
      invitationId: req.params.id,
      actorMembership: req.membership,
      actorScope: req.scope,
      actorUser: req.user,
    });
    return ApiResponse.success(res, 200, 'Invitation resent', result);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/invitations/:id/revoke — revoke a pending invitation.
 */
const revokeInvitation = async (req, res, next) => {
  try {
    if (!req.membership) {
      throw new AppError('You do not have an active membership for this organization', 403);
    }
    const result = await invitationService.revokeInvitation({
      invitationId: req.params.id,
      actorMembership: req.membership,
      actorScope: req.scope,
    });
    return ApiResponse.success(res, 200, 'Invitation revoked', result);
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  createInvitation,
  listInvitations,
  acceptInvitation,
  resendInvitation,
  revokeInvitation,
};
