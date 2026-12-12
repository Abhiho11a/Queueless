const mongoose = require('mongoose');
const User = require('../models/User');
const Branch = require('../models/Branch');
const OrganizationMembership = require('../models/OrganizationMembership');
const BranchAssignment = require('../models/BranchAssignment');
const { createUserByAdmin } = require('../services/auth.service');
const { withTransaction } = require('../utils/transaction');
const { ApiResponse, AppError } = require('../utils/apiResponse');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, BRANCH_ASSIGNMENT_STATUS } = require('../constants');

// Membership (when present) is authoritative for the tenant; the legacy
// User.organizationId is the compatibility fallback (Phase 4.1 pattern).
const resolveOrgId = (req) =>
  (req.membership && req.membership.organizationId
    ? String(req.membership.organizationId)
    : req.user?.organizationId || null);

/**
 * GET /api/staff
 * List all staff members for the admin's organization
 */
const listStaff = async (req, res, next) => {
  try {
    const orgId = resolveOrgId(req);
    if (!orgId) {
      return ApiResponse.error(res, 400, 'Your organization was deleted or you are no longer assigned to an organization. Please contact a platform administrator.');
    }

    const staffList = await User.find({
      organizationId: orgId,
      role: { $in: [ROLES.STAFF, ROLES.ORGANIZATION_ADMIN] },
    })
      .populate('assignedBranchId', 'name code')
      .sort({ createdAt: -1 })
      .select('-password');

    return ApiResponse.success(res, 200, 'Staff retrieved successfully', staffList);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/staff
 * Create and register a new staff operator for the organization.
 *
 * The account is created together with its ACTIVE STAFF membership and an
 * ACTIVE branch assignment in one transaction (BUG-07): without them the
 * client resolves legacy STAFF to the customer workspace and the staff
 * console route (membership-gated) can never be entered.
 */
const createStaff = async (req, res, next) => {
  try {
    const orgId = resolveOrgId(req);
    if (!orgId) {
      return ApiResponse.error(res, 400, 'User is not assigned to an organization');
    }

    const { name, email, password, phone, assignedBranchId } = req.body;
    if (!name || !email || !password) {
      throw new AppError('Name, email, and initial password are required', 400);
    }

    // Resolve the branch the operator will actually work in. A supplied
    // branch must belong to this organization; when none is supplied the
    // organization's first ACTIVE branch is used. A membership without any
    // branch assignment would be scopeless (fail-closed since Phase 4.1),
    // so refusing to guess when the org has no branch is the safe outcome.
    let branchId = assignedBranchId || null;
    if (branchId) {
      if (!mongoose.Types.ObjectId.isValid(String(branchId))) {
        throw new AppError('Assigned branch is invalid', 400);
      }
      const branch = await Branch.findOne({ _id: branchId, organizationId: orgId }).select('_id').lean();
      if (!branch) {
        throw new AppError('Assigned branch not found in your organization', 400);
      }
    } else {
      const fallbackBranch = await Branch.findOne({ organizationId: orgId, status: 'ACTIVE' })
        .sort({ createdAt: 1 })
        .select('_id')
        .lean();
      if (!fallbackBranch) {
        throw new AppError('Your organization has no active branch to assign this staff member to', 400);
      }
      branchId = fallbackBranch._id;
    }

    const newStaff = await withTransaction(async (session) => {
      const staffUser = await createUserByAdmin({
        name,
        email,
        password,
        phone,
        role: ROLES.STAFF,
        organizationId: orgId,
        assignedBranchId: branchId,
      }, session);

      const [membership] = await OrganizationMembership.create([{
        userId: staffUser._id,
        organizationId: orgId,
        role: MEMBERSHIP_ROLES.STAFF,
        status: MEMBERSHIP_STATUS.ACTIVE,
        branchIds: [branchId],
      }], { session });

      await BranchAssignment.create([{
        membershipId: membership._id,
        organizationId: orgId,
        branchId,
        serviceIds: [],
        counterIds: [],
        status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
        assignedBy: req.user.id,
      }], { session });

      return staffUser;
    });

    return ApiResponse.created(res, 'Staff member registered successfully', newStaff);
  } catch (err) {
    if (err && err.code === 11000) {
      return next(new AppError('An account with this email already exists', 409));
    }
    next(err);
  }
};

/**
 * DELETE /api/staff/:id
 * Remove or deactivate a staff member
 */
const deleteStaff = async (req, res, next) => {
  try {
    const orgId = resolveOrgId(req);
    const staffMember = await User.findOne({ _id: req.params.id, organizationId: orgId });
    if (!staffMember) {
      throw new AppError('Staff member not found in your organization', 404);
    }

    // A staff member cannot deactivate themselves (self-lockout).
    if (String(staffMember._id) === String(req.user.id)) {
      throw new AppError('You cannot deactivate your own account.', 403);
    }

    // The last active organization owner must remain active (org lockout).
    if (staffMember.role === ROLES.ORGANIZATION_ADMIN) {
      const ownerMembership = await OrganizationMembership.findOne({
        organizationId: orgId,
        role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
        status: MEMBERSHIP_STATUS.ACTIVE,
      }).lean();
      if (ownerMembership && String(ownerMembership.userId) === String(staffMember._id)) {
        const activeOwnerCount = await OrganizationMembership.countDocuments({
          organizationId: orgId,
          role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
          status: MEMBERSHIP_STATUS.ACTIVE,
        });
        if (activeOwnerCount <= 1) {
          throw new AppError('Cannot deactivate the last active organization owner.', 403);
        }
      }
    }

    staffMember.status = 'INACTIVE';
    // Revoke all sessions for this user (this and every other device) so the
    // deactivation takes effect on live HTTP sessions and sockets (L-08).
    staffMember.sessionVersion = Number(staffMember.sessionVersion || 0) + 1;
    await staffMember.save();

    // Deactivate the staff's membership and branch assignments so the socket
    // access sweep evicts the user from private rooms immediately (L-08).
    const membership = await OrganizationMembership.findOne({
      userId: staffMember._id,
      organizationId: orgId,
    });
    if (membership && membership.status === MEMBERSHIP_STATUS.ACTIVE) {
      membership.status = MEMBERSHIP_STATUS.INACTIVE;
      await membership.save();
      await BranchAssignment.updateMany(
        { membershipId: membership._id, organizationId: orgId },
        { $set: { status: BRANCH_ASSIGNMENT_STATUS.INACTIVE } }
      );
    }

    // Evict live sockets authenticated under a now-stale session version.
    try {
      const { disconnectStaleUserSockets } = require('./socketAccess.service');
      disconnectStaleUserSockets(staffMember._id, staffMember.sessionVersion);
    } catch (err) {
      console.warn('[Auth] Failed to evict stale sockets after staff deactivation:', err.message);
    }

    return ApiResponse.success(res, 200, 'Staff member deactivated successfully', {
      id: staffMember._id,
      status: staffMember.status,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listStaff,
  createStaff,
  deleteStaff,
};
