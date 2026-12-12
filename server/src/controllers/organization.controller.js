const organizationService = require('../services/organization.service');
const User = require('../models/User');
const OrganizationMembership = require('../models/OrganizationMembership');
const OrganizationInvitation = require('../models/OrganizationInvitation');
const membershipService = require('../services/membership.service');
const { ApiResponse, AppError } = require('../utils/apiResponse');
const { withTransaction } = require('../utils/transaction');

/**
 * POST /api/organizations
 * Protected (Org Admin without org, or Super Admin) — Onboard a new tenant organization
 */
const createOrganization = async (req, res, next) => {
  try {
    const dbUser = await User.findById(req.user.id).select('email role platformRole organizationId').lean();
    if (!dbUser) {
      throw new AppError('Account not found', 401);
    }

    const isPlatformAdmin = dbUser.platformRole === 'SUPER_ADMIN' || dbUser.role === 'SUPER_ADMIN';

    if (!isPlatformAdmin) {
      const existingMembership = await OrganizationMembership.findOne({
        userId: req.user.id,
        status: 'ACTIVE',
      }).lean();

      if (dbUser.organizationId || existingMembership) {
        throw new AppError('You are already assigned to an organization.', 409);
      }

      const pendingInvitation = await OrganizationInvitation.findOne({
        email: String(dbUser.email || '').trim().toLowerCase(),
        status: 'PENDING',
        expiresAt: { $gt: new Date() },
      }).lean();

      if (pendingInvitation) {
        throw new AppError(
          'You have a pending organization invitation. Please accept your invitation instead of creating a new organization.',
          409
        );
      }
    }

    let org;
    let membershipCreated = false;
    await withTransaction(async (session) => {
      // Create organization within transaction
      org = await organizationService.createOrganization(req.body, req.user, session);

      // Assign org and create active OWNER membership for non-SuperAdmin creator
      if (!isPlatformAdmin) {
        await User.findByIdAndUpdate(req.user.id, { organizationId: org._id }, { session });
        req.user.organizationId = org._id.toString();

        await membershipService.createMembership({
          userId: req.user.id,
          organizationId: org._id,
          role: 'ORGANIZATION_OWNER',
          status: 'ACTIVE',
        }, session);
        membershipCreated = true;
      }
    }, { allowStandaloneFallback: true });

    return ApiResponse.created(res, 'Organization created successfully', { organization: org, membershipCreated });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/organizations
 * Public — Discover active organizations
 */
const listOrganizations = async (req, res, next) => {
  try {
    const result = await organizationService.listOrganizations(req.query);
    return ApiResponse.success(res, 200, 'Organizations retrieved successfully', result);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/organizations/slug/:slug
 * Public — Get organization profile & branches by slug
 */
const getOrganizationBySlug = async (req, res, next) => {
  try {
    const result = await organizationService.getOrganizationBySlug(req.params.slug);
    return ApiResponse.success(res, 200, 'Organization profile retrieved', result);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/organizations/my
 * Protected (Org Admin) — Get current organization profile
 */
const getMyOrganization = async (req, res, next) => {
  try {
    const dbUser = await User.findById(req.user.id);
    if (!dbUser) {
      return ApiResponse.error(res, 404, 'Organization not found for user');
    }

    let orgId = dbUser.organizationId ? dbUser.organizationId.toString() : null;
    if (!orgId) {
      const membership = await membershipService.resolveActiveMembership(req.user.id);
      if (membership) {
        orgId = membership.organizationId.toString();
        dbUser.organizationId = membership.organizationId;
        await dbUser.save();
      }
    }

    if (!orgId) {
      return ApiResponse.error(res, 400, 'Your organization was deleted or you are no longer assigned to an organization. Please contact a platform administrator.');
    }

    await dbUser.populate('organizationId');
    if (!dbUser.organizationId) {
      return ApiResponse.error(res, 404, 'Organization not found for user');
    }
    const result = await organizationService.getOrganizationProfileForMember(dbUser.organizationId._id);
    return ApiResponse.success(res, 200, 'Your organization profile', result);
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/organizations/:id
 * Protected (Org Admin / Super Admin) — Update organization profile & settings
 */
const updateOrganization = async (req, res, next) => {
  try {
    const org = await organizationService.updateOrganization(req.params.id, req.body);
    return ApiResponse.success(res, 200, 'Organization updated successfully', org);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/organizations/:id/branches
 * Protected (Org Admin) — Create a branch for the organization
 */
const createBranch = async (req, res, next) => {
  try {
    const branch = await organizationService.createBranch(req.params.id, req.body);
    return ApiResponse.created(res, 'Branch created successfully', branch);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/organizations/:id/branches
 * Public/Protected — List branches for an organization
 */
const listBranches = async (req, res, next) => {
  try {
    const branches = await organizationService.listBranches(req.params.id);
    return ApiResponse.success(res, 200, 'Branches retrieved successfully', branches);
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/organizations/:id/branches/:branchId
 * Protected (Org Admin) — Update a branch
 */
const updateBranch = async (req, res, next) => {
  try {
    const branch = await organizationService.updateBranch(
      req.params.id,
      req.params.branchId,
      req.body
    );
    return ApiResponse.success(res, 200, 'Branch updated successfully', branch);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createOrganization,
  listOrganizations,
  getOrganizationBySlug,
  getMyOrganization,
  updateOrganization,
  createBranch,
  listBranches,
  updateBranch,
};
