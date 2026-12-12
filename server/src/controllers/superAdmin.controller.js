const invitationService = require('../services/invitation.service');
const provisioningService = require('../services/provisioning.service');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * POST /api/super-admin/organizations
 * Super Admin only. Creates an organization in PENDING_OWNER_ACTIVATION plus an
 * OWNER invitation. No owner membership is created until acceptance.
 */
const createOrganizationWithOwner = async (req, res, next) => {
  try {
    const result = await invitationService.createOrganizationWithOwner({
      adminUser: { _id: req.user.id },
      name: req.body.name,
      slug: req.body.slug || undefined,
      industryType: req.body.industryType || undefined,
      ownerEmail: req.body.ownerEmail,
      ownerName: req.body.ownerName || undefined,
    });
    return ApiResponse.created(res, 'Organization created and owner invitation issued', result);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/super-admin/organizations/provision
 * Super Admin only. Atomically provisions an organization and its initial
 * Organization Admin account. The admin can log in immediately.
 */
const provisionOrganizationWithAdmin = async (req, res, next) => {
  try {
    const result = await provisioningService.provisionOrganizationWithAdmin({
      adminUser: { _id: req.user.id },
      name: req.body.name,
      slug: req.body.slug || undefined,
      industryType: req.body.industryType || undefined,
      adminName: req.body.adminName,
      adminEmail: req.body.adminEmail,
      adminPassword: req.body.adminPassword,
    });
    return ApiResponse.created(res, 'Organization and admin account provisioned', {
      organization: result.organization,
      user: result.user,
      membership: result.membership,
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  createOrganizationWithOwner,
  provisionOrganizationWithAdmin,
};
