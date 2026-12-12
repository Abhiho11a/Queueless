/**
 * Platform service (Phase 2.4) — Super Admin workspace data + actions.
 *
 * All functions here are platform-scoped: they are called only from Super Admin
 * routes guarded by `requirePlatformAdmin`. They never read client-supplied
 * scope/role fields to decide authorization — the caller is a verified
 * SUPER_ADMIN, and tenant/role data is resolved from the database.
 */
const mongoose = require('mongoose');
const { Organization } = require('../models/Organization');
const User = require('../models/User');
const OrganizationMembership = require('../models/OrganizationMembership');
const OrganizationInvitation = require('../models/OrganizationInvitation');
const BranchAssignment = require('../models/BranchAssignment');
const Branch = require('../models/Branch');
const Department = require('../models/Department');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const Queue = require('../models/Queue');
const SlotReservation = require('../models/SlotReservation');
const { Appointment } = require('../models/Appointment');
const { QueueEntry } = require('../models/QueueEntry');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const invitationService = require('./invitation.service');
const auditService = require('./audit.service');
const { withTransaction } = require('../utils/transaction');
const { AppError } = require('../utils/apiResponse');
const config = require('../config/environment');
const {
  INVITATION_STATUS,
  MEMBERSHIP_STATUS,
  MEMBERSHIP_ROLES,
  ORGANIZATION_LIFECYCLE,
  AUDIT_ACTIONS,
} = require('../constants');

const isValidId = (id) => mongoose.isValidObjectId(id || '');

/** Parse page/limit query params with sane caps. */
function parsePagination(query, defaultLimit = 20) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Platform overview metrics. Backed by real Mongo counts/aggregations; a
 * metric is only included when the collection/model supports it.
 */
async function getOverview() {
  const [totalOrganizations, activeOrgs, onboardingOrgs, pendingOwnerActivations, suspendedOrgs, archivedOrgs, totalUsers, activeMemberships, pendingOwnerInvitations] =
    await Promise.all([
      Organization.countDocuments({}),
      Organization.countDocuments({ status: ORGANIZATION_LIFECYCLE.ACTIVE }),
      Organization.countDocuments({ status: ORGANIZATION_LIFECYCLE.ONBOARDING }),
      Organization.countDocuments({ status: ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION }),
      Organization.countDocuments({ status: ORGANIZATION_LIFECYCLE.SUSPENDED }),
      Organization.countDocuments({ status: ORGANIZATION_LIFECYCLE.ARCHIVED }),
      User.countDocuments({}),
      OrganizationMembership.countDocuments({ status: MEMBERSHIP_STATUS.ACTIVE }),
      OrganizationInvitation.countDocuments({
        status: INVITATION_STATUS.PENDING,
        intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
      }),
    ]);

  const recentActivity = await AuditLog.find({})
    .sort({ createdAt: -1 })
    .limit(8)
    .populate('actorId', 'name email')
    .populate('organizationId', 'name slug')
    .lean();

  return {
    organizations: {
      total: totalOrganizations,
      active: activeOrgs,
      onboarding: onboardingOrgs,
      pendingOwnerActivation: pendingOwnerActivations,
      suspended: suspendedOrgs,
      archived: archivedOrgs,
    },
    users: { total: totalUsers },
    memberships: { active: activeMemberships },
    invitations: {
      pendingOwner: pendingOwnerInvitations,
    },
    recentActivity: recentActivity.map((a) => ({
      _id: a._id,
      action: a.action,
      resourceType: a.resourceType,
      resourceId: a.resourceId,
      metadata: a.metadata,
      createdAt: a.createdAt,
      actor: a.actorId ? { _id: a.actorId._id, name: a.actorId.name, email: a.actorId.email } : null,
      organization: a.organizationId ? { _id: a.organizationId._id, name: a.organizationId.name, slug: a.organizationId.slug } : null,
    })),
  };
}

/**
 * List ALL organizations (every lifecycle status) with search, status filter
 * and pagination. Returns safe fields plus branch/service counts.
 */
async function listOrganizations({ search, status, page, limit }) {
  const { page: p, limit: l, skip } = parsePagination({ page, limit }, 20);
  const query = {};

  if (search && String(search).trim()) {
    const s = String(search).trim();
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [{ name: { $regex: escaped, $options: 'i' } }, { slug: { $regex: escaped, $options: 'i' } }];
  }
  if (status && status !== 'ALL') {
    query.status = status;
  }

  const [items, total] = await Promise.all([
    Organization.find(query)
      .select('name slug industryType adminName adminEmail status createdAt updatedAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(l)
      .lean(),
    Organization.countDocuments(query),
  ]);

  const orgIds = items.map((o) => o._id);
  const [branchCounts, serviceCounts, ownerInvites, ownerMemberships] = await Promise.all([
    Branch.aggregate([
      { $match: { organizationId: { $in: orgIds } } },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]),
    require('../models/Service').aggregate([
      { $match: { organizationId: { $in: orgIds } } },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]),
    OrganizationInvitation.find({
      organizationId: { $in: orgIds },
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    })
      .sort({ createdAt: -1 })
      .select('organizationId status email createdAt')
      .lean(),
    OrganizationMembership.find({
      organizationId: { $in: orgIds },
      role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    })
      .sort({ createdAt: -1 })
      .select('organizationId status')
      .lean(),
  ]);

  const branchMap = new Map(branchCounts.map((b) => [b._id.toString(), b.count]));
  const serviceMap = new Map(serviceCounts.map((s) => [s._id.toString(), s.count]));
  const ownerMap = new Map();
  const ownerMembershipMap = new Map();

  for (const inv of ownerInvites) {
    const key = String(inv.organizationId);
    if (!ownerMap.has(key)) ownerMap.set(key, inv);
  }
  for (const membership of ownerMemberships) {
    const key = String(membership.organizationId);
    if (!ownerMembershipMap.has(key)) ownerMembershipMap.set(key, membership);
  }

  const itemsOut = items.map((o) => ({
    ...o,
    branchCount: branchMap.get(o._id.toString()) || 0,
    serviceCount: serviceMap.get(o._id.toString()) || 0,
    ownerMembershipStatus: ownerMembershipMap.get(o._id.toString())?.status || null,
    ownerInvitation: ownerMap.get(o._id.toString())
      ? {
          _id: ownerMap.get(o._id.toString())._id,
          email: ownerMap.get(o._id.toString()).email,
          status: ownerMap.get(o._id.toString()).status,
          createdAt: ownerMap.get(o._id.toString()).createdAt,
        }
      : null,
  }));

  return {
    items: itemsOut,
    pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
  };
}

/**
 * Single organization detail with owner-invitation state.
 */
async function getOrganizationDetail(organizationId) {
  if (!isValidId(organizationId)) {
    throw new AppError('Organization not found', 404);
  }
  const org = await Organization.findById(organizationId).lean();
  if (!org) {
    throw new AppError('Organization not found', 404);
  }

  const [branchCount, serviceCount, ownerInvitation, ownerMembership] = await Promise.all([
    Branch.countDocuments({ organizationId: org._id }),
    require('../models/Service').countDocuments({ organizationId: org._id }),
    OrganizationInvitation.findOne({
      organizationId: org._id,
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    })
      .sort({ createdAt: -1 })
      .select('email status createdAt acceptedAt expiresAt invitedBy')
      .populate('invitedBy', 'name email')
      .lean(),
    OrganizationMembership.findOne({
      organizationId: org._id,
      role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    })
      .sort({ createdAt: -1 })
      .select('status')
      .lean(),
  ]);

  return {
    organization: {
      ...org,
      branchCount,
      serviceCount,
      ownerMembershipStatus: ownerMembership?.status || null,
    },
    ownerInvitation: ownerInvitation
      ? {
          _id: ownerInvitation._id,
          email: ownerInvitation.email,
          status: ownerInvitation.status,
          createdAt: ownerInvitation.createdAt,
          acceptedAt: ownerInvitation.acceptedAt || null,
          expiresAt: ownerInvitation.expiresAt,
          invitedBy: ownerInvitation.invitedBy
            ? { _id: ownerInvitation.invitedBy._id, name: ownerInvitation.invitedBy.name, email: ownerInvitation.invitedBy.email }
            : null,
        }
      : null,
  };
}

/** List invitations platform-wide with filters. Never returns token hashes. */
async function listInvitations({ status, organizationId, role, search, page, limit }) {
  const { page: p, limit: l, skip } = parsePagination({ page, limit }, 20);
  const query = {};

  if (status && status !== 'ALL') query.status = status;
  if (role && role !== 'ALL') query.intendedRole = role;
  if (organizationId && isValidId(organizationId)) query.organizationId = organizationId;
  if (search && String(search).trim()) {
    query.email = { $regex: String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  const [items, total] = await Promise.all([
    OrganizationInvitation.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(l)
      .populate('invitedBy', 'name email')
      .populate('organizationId', 'name slug')
      .lean(),
    OrganizationInvitation.countDocuments(query),
  ]);

  return {
    items: items.map((inv) => invitationService.sanitizeInvitation(inv)),
    pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
  };
}

async function _getInvitation(invitationId) {
  if (!isValidId(invitationId)) {
    throw new AppError('Invitation not found', 404);
  }
  const invitation = await OrganizationInvitation.findById(invitationId);
  if (!invitation) {
    throw new AppError('Invitation not found', 404);
  }
  return invitation;
}

/** Platform-scoped resend. Reissues the token; old token becomes invalid. */
async function resendInvitation({ invitationId, adminUser }) {
  try {
    const invitation = await _getInvitation(invitationId);
    if (invitation.status !== INVITATION_STATUS.PENDING) {
      throw new AppError('Only pending invitations can be resent', 400);
    }
    const { token, tokenHash } = await invitationService.issueToken();
    const expiresAt = new Date(Date.now() + config.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000);
    invitation.tokenHash = tokenHash;
    invitation.expiresAt = expiresAt;
    await invitation.save();

    await auditService.recordAudit({
      actorId: adminUser._id,
      organizationId: invitation.organizationId,
      action: AUDIT_ACTIONS.INVITATION_RESENT,
      resourceType: 'OrganizationInvitation',
      resourceId: invitation._id,
      metadata: { email: invitation.email, intendedRole: invitation.intendedRole },
    });

    const delivery = await require('./mailer.service').deliverInvitation({ invitation, token });
    return { invitation: invitationService.sanitizeInvitation(invitation), delivery };
  } catch (err) {
    console.error('[PLATFORM RESEND] Error:', err.message, err.stack);
    throw err;
  }
}

/** Platform-scoped revoke. */
async function revokeInvitation({ invitationId, adminUser }) {
  const invitation = await _getInvitation(invitationId);
  if (invitation.status !== INVITATION_STATUS.PENDING) {
    throw new AppError('Only pending invitations can be revoked', 400);
  }
  invitation.status = INVITATION_STATUS.REVOKED;
  invitation.revokedAt = new Date();
  await invitation.save();

  await auditService.recordAudit({
    actorId: adminUser._id,
    organizationId: invitation.organizationId,
    action: AUDIT_ACTIONS.INVITATION_REVOKED,
    resourceType: 'OrganizationInvitation',
    resourceId: invitation._id,
    metadata: { email: invitation.email, intendedRole: invitation.intendedRole },
  });

  return { invitation: invitationService.sanitizeInvitation(invitation) };
}

/**
 * Platform user listing. Only safe fields are returned (no password / token
 * hashes). membershipCount is derived from OrganizationMembership.
 */
async function listUsers({ search, platformRole, status, page, limit }) {
  const { page: p, limit: l, skip } = parsePagination({ page, limit }, 20);
  const query = {};

  if (search && String(search).trim()) {
    const s = String(search).trim();
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [{ name: { $regex: escaped, $options: 'i' } }, { email: { $regex: escaped, $options: 'i' } }];
  }
  if (platformRole && platformRole !== 'ALL') query.platformRole = platformRole;
  if (status && status !== 'ALL') query.status = status;

  const [items, total] = await Promise.all([
    User.find(query)
      .select('name email platformRole role status createdAt updatedAt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(l)
      .lean(),
    User.countDocuments(query),
  ]);

  const userIds = items.map((u) => u._id);
  const [membershipCounts, memberships] = await Promise.all([
    OrganizationMembership.aggregate([
      { $match: { userId: { $in: userIds } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
    OrganizationMembership.find({ userId: { $in: userIds } }).select('userId organizationId').lean(),
  ]);
  const membershipMap = new Map(membershipCounts.map((m) => [m._id.toString(), m.count]));

  const orgIds = [...new Set([
    ...items.map((u) => u.organizationId).filter(Boolean).map(String),
    ...memberships.map((m) => m.organizationId).filter(Boolean).map(String),
  ])];
  const existingOrgs = orgIds.length
    ? await Organization.find({ _id: { $in: orgIds } }).select('_id').lean()
    : [];
  const existingOrgSet = new Set(existingOrgs.map((o) => String(o._id)));

  const userOrgIds = new Map();
  for (const u of items) {
    const set = userOrgIds.get(String(u._id)) || new Set();
    if (u.organizationId) set.add(String(u.organizationId));
    userOrgIds.set(String(u._id), set);
  }
  for (const m of memberships) {
    const set = userOrgIds.get(String(m.userId)) || new Set();
    if (m.organizationId) set.add(String(m.organizationId));
    userOrgIds.set(String(m.userId), set);
  }

  return {
    items: items.map((u) => {
      const linkedOrgIds = [...(userOrgIds.get(String(u._id)) || [])];
      const hasExistingOrganization = linkedOrgIds.some((id) => existingOrgSet.has(id));
      return {
        ...u,
        membershipCount: membershipMap.get(u._id.toString()) || 0,
        hasExistingOrganization,
      };
    }),
    pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
  };
}

/**
 * Read-only audit log listing with filters.
 */
async function listAudits({ action, organizationId, actorId, from, to, page, limit }) {
  const { page: p, limit: l, skip } = parsePagination({ page, limit }, 20);
  const query = {};

  if (action && action !== 'ALL') query.action = action;
  if (organizationId && isValidId(organizationId)) query.organizationId = organizationId;
  if (actorId && isValidId(actorId)) query.actorId = actorId;
  if (from || to) {
    query.createdAt = {};
    if (from) query.createdAt.$gte = new Date(from);
    if (to) query.createdAt.$lte = new Date(to);
  }

  const [items, total] = await Promise.all([
    AuditLog.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(l)
      .populate('actorId', 'name email')
      .populate('organizationId', 'name slug')
      .populate('branchId', 'name')
      .lean(),
    AuditLog.countDocuments(query),
  ]);

  return {
    items: items.map((a) => ({
      _id: a._id,
      action: a.action,
      resourceType: a.resourceType,
      resourceId: a.resourceId,
      metadata: a.metadata,
      createdAt: a.createdAt,
      actor: a.actorId ? { _id: a.actorId._id, name: a.actorId.name, email: a.actorId.email } : null,
      organization: a.organizationId ? { _id: a.organizationId._id, name: a.organizationId.name, slug: a.organizationId.slug } : null,
      branch: a.branchId ? { _id: a.branchId._id, name: a.branchId.name } : null,
    })),
    pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
  };
}

/**
 * Safe user detail (platform side).
 */
async function getUserDetail(userId) {
  if (!isValidId(userId)) {
    throw new AppError('User not found', 404);
  }
  const user = await User.findById(userId)
    .select('name email platformRole role status createdAt updatedAt')
    .lean();
  if (!user) {
    throw new AppError('User not found', 404);
  }
  const memberships = await OrganizationMembership.find({ userId: user._id })
    .select('organizationId role status managerScope branchIds createdAt')
    .populate('organizationId', 'name slug status')
    .lean();
  const linkedOrgExists = await getExistingLinkedOrganization(user);
  return {
    user: { ...user, hasExistingOrganization: Boolean(linkedOrgExists), memberships: memberships.map((m) => ({
      _id: m._id,
      role: m.role,
      status: m.status,
      managerScope: m.managerScope || null,
      branchIds: m.branchIds || [],
      createdAt: m.createdAt,
      organization: m.organizationId
        ? { _id: m.organizationId._id, name: m.organizationId.name, slug: m.organizationId.slug, status: m.organizationId.status }
        : null,
    })) },
  };
}

async function getExistingLinkedOrganization(user) {
  const membershipOrgIds = await OrganizationMembership.find({ userId: user._id }).distinct('organizationId');
  const candidateIds = [...new Set([user.organizationId, ...membershipOrgIds].filter(Boolean).map(String))];
  if (candidateIds.length === 0) return null;
  return Organization.findOne({ _id: { $in: candidateIds } }).select('_id name status').lean();
}

/**
 * Delete a platform user (Super Admin action).
 * Safety guards:
 * - cannot delete yourself
 * - cannot delete SUPER_ADMIN accounts
 * - ORG ADMIN credential can be deleted ONLY when its organization has been deleted
 * - cannot delete users referenced by audit/queue/appointment records (preserves integrity)
 * Cleans up memberships, branch assignments, notifications and reassigns invitations
 * created by the user to the acting admin.
 */
async function deleteUser(userId, adminUser) {
  if (!isValidId(userId)) {
    throw new AppError('User not found', 404);
  }
  if (String(userId) === String(adminUser._id)) {
    throw new AppError('You cannot delete your own account', 400);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  if (User.isPlatformAdmin(user)) {
    throw new AppError('Super admin accounts cannot be deleted', 400);
  }

  const existingOrg = await getExistingLinkedOrganization(user);
  if (existingOrg) {
    throw new AppError(
      'This admin credential can be deleted only after its organization is deleted.',
      409
    );
  }

  const [appointmentCount, queueEntryCount, auditCount] = await Promise.all([
    Appointment.countDocuments({ customerId: user._id }),
    QueueEntry.countDocuments({ customerId: user._id }),
    AuditLog.countDocuments({ actorId: user._id }),
  ]);

  if (appointmentCount > 0 || queueEntryCount > 0 || auditCount > 0) {
    throw new AppError(
      'Cannot delete this user because they have existing activity records (appointments, queue entries, or audit logs). Suspend the account instead.',
      409
    );
  }

  await withTransaction(async (session) => {
    await Promise.all([
      OrganizationMembership.deleteMany({ userId: user._id }, { session }),
      BranchAssignment.deleteMany({ userId: user._id }, { session }),
      Notification.deleteMany({ userId: user._id }, { session }),
      OrganizationInvitation.updateMany(
        { invitedBy: user._id },
        { $set: { invitedBy: adminUser._id } },
        { session }
      ),
    ]);

    await User.findByIdAndDelete(user._id, { session });

    await auditService.recordAudit({
      actorId: adminUser._id,
      organizationId: null,
      action: AUDIT_ACTIONS.USER_DELETED,
      resourceType: 'User',
      resourceId: user._id,
      metadata: { name: user.name, email: user.email, platformRole: user.platformRole, role: user.role },
      session,
    });
  });

  return { deleted: true, userId: user._id };
}

/**
 * Hard-delete an organization and ALL of its tenant data (BUG-16):
 * invitations, memberships, branch assignments, departments, services,
 * counters, queues, queue entries, appointments, and slot reservations.
 * User accounts are preserved (they may belong to other organizations) but
 * their dangling legacy organization/branch references are nulled.
 * The whole cascade — including the audit entry — runs in one transaction
 * (standalone MongoDB uses the compensating fallback in utils/transaction),
 * so a partial failure cannot leave a half-deleted tenant.
 */
async function deleteOrganization(organizationId, adminUser) {
  if (!isValidId(organizationId)) {
    throw new AppError('Organization not found', 404);
  }
  const org = await Organization.findById(organizationId);
  if (!org) {
    throw new AppError('Organization not found', 404);
  }

  const id = org._id;
  const orgServices = await Service.find({ organizationId: id }).select('_id').lean();
  const serviceIds = orgServices.map((s) => s._id);

  await withTransaction(async (session) => {
    await Promise.all([
      OrganizationInvitation.deleteMany({ organizationId: id }, { session }),
      OrganizationMembership.deleteMany({ organizationId: id }, { session }),
      BranchAssignment.deleteMany({ organizationId: id }, { session }),
      Department.deleteMany({ organizationId: id }, { session }),
      Counter.deleteMany({ organizationId: id }, { session }),
      Queue.deleteMany({ organizationId: id }, { session }),
      QueueEntry.deleteMany({ organizationId: id }, { session }),
      Appointment.deleteMany({ organizationId: id }, { session }),
      ...(serviceIds.length
        ? [SlotReservation.deleteMany({ serviceId: { $in: serviceIds } }, { session })]
        : []),
      Branch.deleteMany({ organizationId: id }, { session }),
      Service.deleteMany({ organizationId: id }, { session }),
      User.updateMany(
        { organizationId: id },
        { $set: { organizationId: null, assignedBranchId: null } },
        { session }
      ),
    ]);

    await Organization.findByIdAndDelete(id, { session });

    await auditService.recordAudit({
      actorId: adminUser._id,
      organizationId: id,
      action: AUDIT_ACTIONS.ORGANIZATION_DELETED,
      resourceType: 'Organization',
      resourceId: id,
      metadata: { name: org.name, slug: org.slug },
      session,
    });
  });

  return { deleted: true, organizationId: id };
}

module.exports = {
  getOverview,
  listOrganizations,
  getOrganizationDetail,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUserDetail,
  listAudits,
  deleteOrganization,
  deleteUser,
};
