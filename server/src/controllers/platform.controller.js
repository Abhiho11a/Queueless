/**
 * Platform controller (Phase 2.4) — Super Admin workspace handlers.
 * Every handler here runs behind `requirePlatformAdmin`, so the caller is a
 * verified SUPER_ADMIN. Data is resolved from the database; client-supplied
 * scope/tenant fields are never trusted as authorization.
 */
const platformService = require('../services/platform.service');
const { ApiResponse } = require('../utils/apiResponse');

const overview = async (req, res, next) => {
  try {
    const data = await platformService.getOverview();
    return ApiResponse.success(res, 200, 'Platform overview retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const listOrganizations = async (req, res, next) => {
  try {
    const data = await platformService.listOrganizations(req.query);
    return ApiResponse.success(res, 200, 'Organizations retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const getOrganization = async (req, res, next) => {
  try {
    const data = await platformService.getOrganizationDetail(req.params.id);
    return ApiResponse.success(res, 200, 'Organization retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const listInvitations = async (req, res, next) => {
  try {
    const data = await platformService.listInvitations(req.query);
    return ApiResponse.success(res, 200, 'Invitations retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const resendInvitation = async (req, res, next) => {
  try {
    const data = await platformService.resendInvitation({ invitationId: req.params.id, adminUser: { _id: req.user.id } });
    return ApiResponse.success(res, 200, 'Invitation resent', data);
  } catch (err) {
    return next(err);
  }
};

const revokeInvitation = async (req, res, next) => {
  try {
    const data = await platformService.revokeInvitation({ invitationId: req.params.id, adminUser: { _id: req.user.id } });
    return ApiResponse.success(res, 200, 'Invitation revoked', data);
  } catch (err) {
    return next(err);
  }
};

const listUsers = async (req, res, next) => {
  try {
    const data = await platformService.listUsers(req.query);
    return ApiResponse.success(res, 200, 'Platform users retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const getUser = async (req, res, next) => {
  try {
    const data = await platformService.getUserDetail(req.params.id);
    return ApiResponse.success(res, 200, 'User retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const listAudits = async (req, res, next) => {
  try {
    const data = await platformService.listAudits(req.query);
    return ApiResponse.success(res, 200, 'Audit logs retrieved', data);
  } catch (err) {
    return next(err);
  }
};

const deleteOrganization = async (req, res, next) => {
  try {
    const data = await platformService.deleteOrganization(req.params.id, { _id: req.user.id });
    return ApiResponse.success(res, 200, 'Organization deleted', data);
  } catch (err) {
    return next(err);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    const data = await platformService.deleteUser(req.params.id, { _id: req.user.id });
    return ApiResponse.success(res, 200, 'User deleted', data);
  } catch (err) {
    return next(err);
  }
};

module.exports = {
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
};
