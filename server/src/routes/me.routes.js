/**
 * Workspace & membership routes (Phase 2.0 D6 / Phase 2.2).
 *
 *   GET  /api/me/memberships — list the authenticated user's memberships.
 *   POST /api/me/workspace    — select a workspace; returns a signed, short-lived
 *                               workspace context (JWT) for subsequent requests.
 *
 * Security:
 *   - Only the authenticated user's own memberships are ever listed.
 *   - Selection is allowed only when the membership is ACTIVE and belongs to the
 *     user; the organization must be available.
 *   - Invitation token hashes are never exposed (select:false in the model).
 */

const express = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const { ApiResponse } = require('../utils/apiResponse');
const membershipService = require('../services/membership.service');
const OrganizationMembership = require('../models/OrganizationMembership');
const BranchAssignment = require('../models/BranchAssignment');
const { Organization } = require('../models/Organization');
const { MEMBERSHIP_STATUS, BRANCH_ASSIGNMENT_STATUS, ORGANIZATION_LIFECYCLE } = require('../constants');

const router = express.Router();

// All routes require authentication.
router.use(authenticate);

/**
 * GET /api/me/memberships
 */
router.get('/memberships', async (req, res, next) => {
  try {
    const memberships = await membershipService.listUserMemberships(req.user.id);
    return ApiResponse.success(res, 200, 'Memberships retrieved', { memberships });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/me/workspace
 * Body: { membershipId }
 */
router.post('/workspace', async (req, res, next) => {
  try {
    const { membershipId } = req.body || {};
    if (!membershipId) {
      return ApiResponse.error(res, 400, 'membershipId is required');
    }

    const membership = await OrganizationMembership.findOne({
      _id: membershipId,
      userId: req.user.id,
    });
    if (!membership) {
      return ApiResponse.error(res, 403, 'Membership not found for this user');
    }
    if (membership.status !== MEMBERSHIP_STATUS.ACTIVE) {
      return ApiResponse.error(res, 403, 'Membership is not active');
    }

    const org = await Organization.findById(membership.organizationId).select('status');
    if (!org || !['ACTIVE', 'ONBOARDING'].includes(org.status)) {
      return ApiResponse.error(res, 403, 'Organization is not active');
    }

    const User = require('../models/User');
    const sessionUser = await User.findById(membership.userId).select('+sessionVersion').lean();
    const workspaceToken = membershipService.signWorkspaceToken({
      membershipId: membership._id,
      userId: membership.userId,
      sessionVersion: sessionUser ? sessionUser.sessionVersion : 0,
    });

    return ApiResponse.success(res, 200, 'Workspace selected', { workspaceToken });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/me/staff-branches
 * Staff self-service: the branches where the AUTHENTICATED user holds an ACTIVE
 * branch assignment in an ACTIVE organization with an ACTIVE membership.
 *
 * Security: strictly scoped to the caller's own memberships/assignments — the
 * caller can never enumerate another user's or organization's branches. This is
 * the staff-appropriate data source for the staff console (the legacy
 * `GET /api/organizations/my` route is admin-gated and would deny STAFF users).
 */
router.get('/staff-branches', async (req, res, next) => {
  try {
    const memberships = await OrganizationMembership.find({
      userId: req.user.id,
      status: MEMBERSHIP_STATUS.ACTIVE,
    }).select('_id organizationId');

    if (!memberships.length) {
      return ApiResponse.success(res, 200, 'No active memberships', { branches: [] });
    }

    const membershipIds = memberships.map((m) => m._id);
    const orgIds = memberships.map((m) => m.organizationId);
    const now = new Date();

    const assignments = await BranchAssignment.find({
      membershipId: { $in: membershipIds },
      status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
      $or: [
        { validFrom: null, validUntil: null },
        { validFrom: null, validUntil: { $gt: now } },
        { validFrom: { $lte: now }, validUntil: { $gt: now } },
        { validFrom: { $lte: now }, validUntil: null },
      ],
    }).populate('branchId');

    const activeOrgs = await Organization.find({
      _id: { $in: orgIds },
      status: ORGANIZATION_LIFECYCLE.ACTIVE,
    }).select('_id');
    const activeOrgIds = new Set(activeOrgs.map((o) => String(o._id)));

    const branches = [];
    const seen = new Set();
    for (const a of assignments) {
      if (!activeOrgIds.has(String(a.organizationId))) continue;
      const b = a.branchId;
      if (!b || seen.has(String(b._id))) continue;
      seen.add(String(b._id));
      branches.push(b);
    }

    return ApiResponse.success(res, 200, 'Assigned branches retrieved', { branches });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
