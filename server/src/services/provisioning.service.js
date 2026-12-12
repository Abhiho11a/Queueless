const crypto = require('crypto');
const User = require('../models/User');
const { Organization } = require('../models/Organization');
const OrganizationMembership = require('../models/OrganizationMembership');
const AuditLog = require('../models/AuditLog');
const { AppError } = require('../utils/apiResponse');
const { withTransaction } = require('../utils/transaction');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  ORGANIZATION_LIFECYCLE,
  ROLES,
  AUDIT_ACTIONS,
} = require('../constants');
const auditService = require('./audit.service');

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_STRENGTH = /^(?=.*[A-Za-z])(?=.*\d).+$/;

/**
 * Atomically provision an organization and its initial Organization Admin.
 *
 * Creates the Organization, User account, and ACTIVE OrganizationMembership
 * in a single transaction. The admin can log in immediately with the assigned
 * email and initial password.
 *
 * @param {object} params
 * @param {object} params.adminUser - Super Admin performing provisioning
 * @param {string} params.name - Organization name
 * @param {string} [params.slug] - Organization slug (auto-generated if omitted)
 * @param {string} [params.industryType] - Organization industry type
 * @param {string} params.adminName - Initial admin full name
 * @param {string} params.adminEmail - Initial admin email
 * @param {string} params.adminPassword - Initial admin password
 * @returns {Promise<{organization, user, membership}>}
 */
async function provisionOrganizationWithAdmin({
  adminUser,
  name,
  slug,
  industryType,
  adminName,
  adminEmail,
  adminPassword,
}) {
  const organizationName = String(name || '').trim();
  if (!organizationName || organizationName.length > 100) {
    throw new AppError('Organization name is required and must be 100 characters or fewer', 400);
  }

  const normalizedAdminEmail = normalizeEmail(adminEmail);
  if (!/^\S+@\S+\.\S+$/.test(normalizedAdminEmail)) {
    throw new AppError('A valid admin email is required', 400);
  }

  const normalizedAdminName = String(adminName || '').trim();
  if (!normalizedAdminName || normalizedAdminName.length > 100) {
    throw new AppError('Admin full name is required', 400);
  }

  if (!adminPassword || String(adminPassword).length < MIN_PASSWORD_LENGTH) {
    throw new AppError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      400
    );
  }
  if (!PASSWORD_STRENGTH.test(String(adminPassword))) {
    throw new AppError('Password must include at least one letter and one number', 400);
  }

  const requestedSlug = slug ? String(slug).trim() : '';
  if (requestedSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(requestedSlug)) {
    throw new AppError('Slug must be lowercase letters, numbers and hyphens', 400);
  }

  // Reject if an account with this email already exists.
  const existingUser = await User.findOne({ email: normalizedAdminEmail });
  if (existingUser) {
    throw new AppError(
      'An account with this email already exists. Please use a different email.',
      409
    );
  }

  let result;
  try {
    result = await withTransaction(async (session) => {
    let standaloneOrganizationId = null;
    let standaloneUserId = null;
    const standaloneAuditIds = [];
    try {
      // Generated slugs receive a suffix; an explicitly requested slug must be unique.
      let baseSlug = String(requestedSlug || organizationName || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (!baseSlug) baseSlug = 'organization';
      let candidate = baseSlug;
      let n = 1;
      while (await Organization.findOne({ slug: candidate }).session(session)) {
        if (requestedSlug) {
          throw new AppError('An organization with this slug already exists', 409);
        }
        candidate = `${baseSlug}-${n}`;
        n += 1;
      }

      // Create the organization in ONBOARDING (owner membership is ACTIVE).
      const org = await Organization.create(
        [
          {
            name: organizationName,
            slug: candidate,
            industryType: industryType || 'OTHER',
            adminEmail: normalizedAdminEmail,
            adminName: normalizedAdminName,
            status: ORGANIZATION_LIFECYCLE.ONBOARDING,
          },
        ],
        { session }
      );
      if (!session) standaloneOrganizationId = org[0]._id;

      // Create the admin user account. Password is hashed by the User pre-save hook.
      const user = await User.create(
        [
          {
            name: normalizedAdminName,
            email: normalizedAdminEmail,
            password: adminPassword,
            phone: null,
            platformRole: 'USER',
            role: ROLES.ORGANIZATION_ADMIN,
            organizationId: org[0]._id,
            status: 'ACTIVE',
            mustChangePassword: true,
          },
        ],
        { session }
      );
      if (!session) standaloneUserId = user[0]._id;

      // Create the ACTIVE OrganizationMembership for the admin as ORGANIZATION_OWNER.
      const membership = await OrganizationMembership.create(
        [
          {
            userId: user[0]._id,
            organizationId: org[0]._id,
            role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
            status: MEMBERSHIP_STATUS.ACTIVE,
            invitedBy: adminUser._id,
            invitedAt: new Date(),
            activatedAt: new Date(),
          },
        ],
        { session }
      );

      const organizationAudit = await auditService.recordAudit({
        actorId: adminUser._id,
        organizationId: org[0]._id,
        action: AUDIT_ACTIONS.ORGANIZATION_CREATED,
        resourceType: 'Organization',
        resourceId: org[0]._id,
        metadata: { name: organizationName, slug: candidate, adminEmail: normalizedAdminEmail },
        session,
      });
      if (!session) standaloneAuditIds.push(organizationAudit._id);

      const membershipAudit = await auditService.recordAudit({
        actorId: user[0]._id,
        organizationId: org[0]._id,
        action: AUDIT_ACTIONS.MEMBERSHIP_CREATED,
        resourceType: 'OrganizationMembership',
        resourceId: membership[0]._id,
        metadata: { intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER },
        session,
      });
      if (!session) standaloneAuditIds.push(membershipAudit._id);

      return {
        organization: org[0].toJSON(),
        user: user[0].toSafeObject(),
        membership: membership[0].toJSON(),
      };
    } catch (error) {
      if (!session && standaloneOrganizationId) {
        try {
          await Promise.all([
            OrganizationMembership.deleteMany({ organizationId: standaloneOrganizationId }),
            standaloneUserId ? User.deleteOne({ _id: standaloneUserId }) : Promise.resolve(),
            standaloneAuditIds.length
              ? AuditLog.deleteMany({ _id: { $in: standaloneAuditIds } })
              : Promise.resolve(),
            Organization.deleteOne({ _id: standaloneOrganizationId }),
          ]);
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            'Provisioning failed and compensation was incomplete'
          );
        }
      }
      throw error;
    }
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const field = error.keyPattern && Object.keys(error.keyPattern)[0];
      if (field === 'email') {
        throw new AppError(
          'An account with this email already exists. Please use a different email.',
          409
        );
      }
      if (field === 'slug') {
        throw new AppError('An organization with this slug already exists', 409);
      }
    }
    throw error;
  }

  return {
    organization: result.organization,
    user: result.user,
    membership: result.membership,
  };
}

module.exports = {
  provisionOrganizationWithAdmin,
  normalizeEmail,
  MIN_PASSWORD_LENGTH,
};
