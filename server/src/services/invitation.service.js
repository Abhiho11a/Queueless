const crypto = require('crypto');
const User = require('../models/User');
const { Organization } = require('../models/Organization');
const Branch = require('../models/Branch');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const OrganizationMembership = require('../models/OrganizationMembership');
const BranchAssignment = require('../models/BranchAssignment');
const OrganizationInvitation = require('../models/OrganizationInvitation');
const AuditLog = require('../models/AuditLog');
const auditService = require('./audit.service');
const mailer = require('./mailer.service');
const config = require('../config/environment');
const { AppError } = require('../utils/apiResponse');
const { withTransaction } = require('../utils/transaction');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
  INVITATION_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ORGANIZATION_LIFECYCLE,
  AUDIT_ACTIONS,
  ROLES,
} = require('../constants');

// ── Token helpers (Phase 2.3 §4) ───────────────────────────────────────────
// crypto.randomBytes(32); store only the SHA-256 hash. Never store/log the raw
// token, and never expose the hash through responses.

function generateInvitationToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEquals(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase();
}

// ── Role / authority matrix (Phase 2.0 D7.1) ───────────────────────────────
// Who may invite whom. Scope is enforced separately (branch containment).
const INVITE_MATRIX = Object.freeze({
  SUPER_ADMIN: [MEMBERSHIP_ROLES.ORGANIZATION_OWNER],
  [MEMBERSHIP_ROLES.ORGANIZATION_OWNER]: [
    MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    MEMBERSHIP_ROLES.BRANCH_MANAGER,
    MEMBERSHIP_ROLES.STAFF,
  ],
  [MEMBERSHIP_ROLES.ORGANIZATION_MANAGER]: [
    MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    MEMBERSHIP_ROLES.BRANCH_MANAGER,
    MEMBERSHIP_ROLES.STAFF,
  ],
  [MEMBERSHIP_ROLES.BRANCH_MANAGER]: [MEMBERSHIP_ROLES.STAFF],
  [MEMBERSHIP_ROLES.STAFF]: [],
});

/**
 * Can `inviterRole` (with `inviterScope`) grant `intendedRole` with the given
 * target scope? Pure predicate used for both creation and resend/revoke checks.
 */
function canGrant(inviterRole, inviterScope, intendedRole, targetScope) {
  const allowed = INVITE_MATRIX[inviterRole] || [];
  if (!allowed.includes(intendedRole)) return false;

  // Manager scope cannot exceed the inviter's own authority.
  if (intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER) {
    const wantsWide = targetScope.managerScope === MANAGER_SCOPE.ORG_WIDE;
    const inviterWide =
      inviterRole === MEMBERSHIP_ROLES.ORGANIZATION_OWNER ||
      (inviterRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER &&
        inviterScope &&
        inviterScope.orgWide);
    if (wantsWide && !inviterWide) return false;
  }

  // Branch containment: target branches must lie inside the inviter's scope.
  const branches = targetScope.branchIds || [];
  if (branches.length > 0) {
    const inviterWide =
      inviterRole === MEMBERSHIP_ROLES.ORGANIZATION_OWNER ||
      (inviterScope && inviterScope.orgWide);
    if (inviterWide) return true;
    const owned = new Set((inviterScope && inviterScope.branches) || []);
    for (const b of branches) {
      if (!owned.has(String(b))) return false;
    }
  }
  return true;
}

/**
 * Validate that the target scope references are internally consistent and
 * belong to the organization. Used at create time (and re-validated at accept).
 */
async function assertScopeIntegrity({ organizationId, branchIds, serviceIds, counterIds }) {
  const branchSet = [...new Set((branchIds || []).map(String))];

  if (branchSet.length > 0) {
    const branchCount = await Branch.countDocuments({
      _id: { $in: branchSet },
      organizationId,
    });
    if (branchCount !== branchSet.length) {
      throw new AppError('One or more branches do not belong to this organization', 400);
    }
  }

  if ((serviceIds || []).length > 0) {
    const svcCount = await Service.countDocuments({
      _id: { $in: serviceIds.map(String) },
      organizationId,
      branchId: { $in: branchSet },
    });
    if (svcCount !== new Set(serviceIds.map(String)).size) {
      throw new AppError('One or more services do not belong to the selected branches', 400);
    }
  }

  if ((counterIds || []).length > 0) {
    const cntCount = await Counter.countDocuments({
      _id: { $in: counterIds.map(String) },
      organizationId,
      branchId: { $in: branchSet },
    });
    if (cntCount !== new Set(counterIds.map(String)).size) {
      throw new AppError('One or more counters do not belong to the selected branches', 400);
    }
  }
}

/**
 * Sanitize an invitation for API responses. Never includes tokenHash.
 */
function sanitizeInvitation(inv) {
  return {
    _id: inv._id,
    organizationId: inv.organizationId,
    email: inv.email,
    invitedBy: inv.invitedBy,
    intendedRole: inv.intendedRole,
    managerScope: inv.managerScope || null,
    branchIds: inv.branchIds || [],
    serviceIds: inv.serviceIds || [],
    counterIds: inv.counterIds || [],
    expiresAt: inv.expiresAt,
    acceptedAt: inv.acceptedAt || null,
    revokedAt: inv.revokedAt || null,
    status: inv.status,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

// ── Organization creation + owner invitation (Super Admin) ────────────────

/**
 * Create a new organization in PENDING_OWNER_ACTIVATION plus an OWNER
 * invitation. The owner membership is NOT created until acceptance.
 */
async function createOrganizationWithOwner({ adminUser, name, slug, industryType, ownerEmail, ownerName }) {
  const normalizedOwnerEmail = normalizeEmail(ownerEmail);
  if (!normalizedOwnerEmail) {
    throw new AppError('An owner email is required', 400);
  }

  const result = await withTransaction(async (session) => {
    let standaloneOrganizationId = null;
    const standaloneAuditIds = [];
    try {
    // Slug uniqueness (mirrors organization.service.createOrganization).
    let baseSlug = String(slug || name || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!baseSlug) baseSlug = 'organization';
    let candidate = baseSlug;
    let n = 1;
    while (await Organization.findOne({ slug: candidate }).session(session)) {
      candidate = `${baseSlug}-${n}`;
      n += 1;
    }

    const org = await Organization.create(
      [
        {
          name,
          slug: candidate,
          industryType: industryType || 'OTHER',
          // Owner invitations are always explicit and single-use, including
          // when the recipient already has an account. The recipient must
          // accept the invitation before an owner membership is created.
          status: ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION,
        },
      ],
      { session }
    );
    if (!session) standaloneOrganizationId = org[0]._id;

    const { token, tokenHash } = await issueToken();
    const invitation = await OrganizationInvitation.create(
      [
        {
          organizationId: org[0]._id,
          email: normalizedOwnerEmail,
          invitedBy: adminUser._id,
          intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
          tokenHash,
          expiresAt: new Date(Date.now() + config.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000),
          status: INVITATION_STATUS.PENDING,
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
      metadata: { name, slug: candidate },
      session,
    });
    if (!session) standaloneAuditIds.push(organizationAudit._id);
    const invitationAudit = await auditService.recordAudit({
      actorId: adminUser._id,
      organizationId: org[0]._id,
      action: AUDIT_ACTIONS.INVITATION_CREATED,
      resourceType: 'OrganizationInvitation',
      resourceId: invitation[0]._id,
      metadata: { intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, email: normalizedOwnerEmail },
      session,
    });
    if (!session) standaloneAuditIds.push(invitationAudit._id);

    return {
      organization: org[0].toJSON(),
      invitation: invitation[0],
      token,
    };
    } catch (error) {
      if (!session && standaloneOrganizationId) {
        try {
          await Promise.all([
            OrganizationInvitation.deleteMany({ organizationId: standaloneOrganizationId }),
            standaloneAuditIds.length
              ? AuditLog.deleteMany({ _id: { $in: standaloneAuditIds } })
              : Promise.resolve(),
            Organization.deleteOne({ _id: standaloneOrganizationId }),
          ]);
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            'Standalone organization creation failed and compensation was incomplete'
          );
        }
      }
      throw error;
    }
  });

  const delivery = await mailer.deliverInvitation({
    invitation: result.invitation,
    token: result.token,
  });
  return {
    organization: result.organization,
    invitation: sanitizeInvitation(result.invitation),
    delivery,
  };
}

async function issueToken() {
  const token = generateInvitationToken();
  return { token, tokenHash: hashToken(token) };
}

// ── Invitation creation (within an organization membership scope) ──────────

const createInvitation = async ({ actorMembership, actorScope, payload }) => {
  const organizationId = actorMembership.organizationId;
  const inviterRole = actorMembership.role;
  const email = normalizeEmail(payload.email);
  const intendedRole = payload.intendedRole;
  const managerScope =
    intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER
      ? payload.managerScope || MANAGER_SCOPE.SELECTED_BRANCHES
      : undefined;
  const branchIds = (payload.branchIds || []).map(String);
  const serviceIds = (payload.serviceIds || []).map(String);
  const counterIds = (payload.counterIds || []).map(String);

  // Roles that operate within branches must carry explicit branch scope;
  // otherwise acceptance would mint a scopeless (fail-open) membership
  // (BUG-12).
  const requiresBranches =
    intendedRole === MEMBERSHIP_ROLES.STAFF ||
    intendedRole === MEMBERSHIP_ROLES.BRANCH_MANAGER ||
    (intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER &&
      managerScope === MANAGER_SCOPE.SELECTED_BRANCHES);
  if (requiresBranches && branchIds.length === 0) {
    throw new AppError('At least one branch must be selected for this role', 400);
  }

  const targetScope = { managerScope, branchIds, serviceIds, counterIds };
  if (!canGrant(inviterRole, actorScope, intendedRole, targetScope)) {
    throw new AppError('You are not permitted to issue this invitation', 403);
  }
  await assertScopeIntegrity({ organizationId, branchIds, serviceIds, counterIds });

  const { token, tokenHash } = await issueToken();
  const expiresAt = new Date(Date.now() + config.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000);

  const result = await withTransaction(async (session) => {
    const standaloneChanges = {
      invitationId: null,
      created: false,
      saved: false,
      tokenHash: null,
      previous: null,
      auditId: null,
    };
    try {
    // Duplicate pending handling (D7.3): at most one PENDING per (email, org).
    const existing = await OrganizationInvitation.findOne({
      email,
      organizationId,
      status: INVITATION_STATUS.PENDING,
    }).session(session).select('+tokenHash');

    if (existing) {
      // A lower-privileged inviter may not modify a more privileged pending
      // invitation. Require the inviter to be able to grant BOTH the existing
      // and the new desired role/scope.
      const existingScope = {
        managerScope: existing.managerScope,
        branchIds: existing.branchIds,
        serviceIds: existing.serviceIds,
        counterIds: existing.counterIds,
      };
      if (
        !canGrant(inviterRole, actorScope, existing.intendedRole, existingScope) ||
        !canGrant(inviterRole, actorScope, intendedRole, targetScope)
      ) {
        throw new AppError('You are not permitted to modify this pending invitation', 403);
      }

      if (!session) {
        standaloneChanges.invitationId = existing._id;
        standaloneChanges.tokenHash = tokenHash;
        standaloneChanges.previous = {
          tokenHash: existing.tokenHash,
          expiresAt: existing.expiresAt,
          intendedRole: existing.intendedRole,
          managerScope: existing.managerScope,
          branchIds: existing.branchIds,
          serviceIds: existing.serviceIds,
          counterIds: existing.counterIds,
          invitedBy: existing.invitedBy,
        };
      }
      existing.tokenHash = tokenHash;
      existing.expiresAt = expiresAt;
      existing.intendedRole = intendedRole;
      existing.managerScope = managerScope || null;
      existing.branchIds = branchIds;
      existing.serviceIds = serviceIds;
      existing.counterIds = counterIds;
      existing.invitedBy = actorMembership.userId;
      await existing.save({ session });
      if (!session) standaloneChanges.saved = true;

      const audit = await auditService.recordAudit({
        actorId: actorMembership.userId,
        organizationId,
        action: AUDIT_ACTIONS.INVITATION_RESENT,
        resourceType: 'OrganizationInvitation',
        resourceId: existing._id,
        metadata: { intendedRole, email },
        session,
      });
      if (!session) standaloneChanges.auditId = audit._id;

      return { invitation: existing, token };
    }

    const invitation = await OrganizationInvitation.create(
      [
        {
          organizationId,
          email,
          invitedBy: actorMembership.userId,
          intendedRole,
          managerScope: managerScope || null,
          branchIds,
          serviceIds,
          counterIds,
          tokenHash,
          expiresAt,
          status: INVITATION_STATUS.PENDING,
        },
      ],
      { session }
    );
    if (!session) {
      standaloneChanges.invitationId = invitation[0]._id;
      standaloneChanges.created = true;
      standaloneChanges.tokenHash = tokenHash;
    }

    const audit = await auditService.recordAudit({
      actorId: actorMembership.userId,
      organizationId,
      action: AUDIT_ACTIONS.INVITATION_CREATED,
      resourceType: 'OrganizationInvitation',
      resourceId: invitation[0]._id,
      metadata: { intendedRole, email },
      session,
    });
    if (!session) standaloneChanges.auditId = audit._id;

    return { invitation: invitation[0], token };
    } catch (error) {
      if (session) throw error;
      const cleanupErrors = [];
      const cleanup = async (operation) => {
        try {
          await operation();
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      };
      if (standaloneChanges.auditId) {
        await cleanup(() => AuditLog.deleteOne({ _id: standaloneChanges.auditId }));
      }
      if (standaloneChanges.created && standaloneChanges.invitationId) {
        await cleanup(() => OrganizationInvitation.deleteOne({
          _id: standaloneChanges.invitationId,
          tokenHash: standaloneChanges.tokenHash,
        }));
      } else if (standaloneChanges.saved && standaloneChanges.previous) {
        await cleanup(async () => {
          const rollback = await OrganizationInvitation.updateOne(
            {
              _id: standaloneChanges.invitationId,
              tokenHash: standaloneChanges.tokenHash,
              status: INVITATION_STATUS.PENDING,
            },
            { $set: standaloneChanges.previous }
          );
          if (rollback.modifiedCount !== 1) {
            throw new Error('Standalone invitation update could not be restored');
          }
        });
      }
      if (cleanupErrors.length) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          'Standalone invitation creation failed and compensation was incomplete'
        );
      }
      throw error;
    }
  });

  const delivery = await mailer.deliverInvitation({
    invitation: result.invitation,
    token: result.token,
  });
  return {
    invitation: sanitizeInvitation(result.invitation),
    delivery,
  };
};

// ── Acceptance (existing or new account) ───────────────────────────────────

const acceptInvitation = async ({ token, authenticatedUser, registration }) => {
  if (!token || typeof token !== 'string') {
    throw new AppError('An invitation token is required', 400);
  }
  const tokenHash = hashToken(token);

  return withTransaction(async (session) => {
    const standaloneChanges = {
      userId: null,
      membershipId: null,
      assignmentIds: [],
      auditIds: [],
      organizationId: null,
      previousOrganizationStatus: null,
      invitationId: null,
      invitationClaimAt: null,
    };
    try {
    const invitation = await OrganizationInvitation.findOne({ tokenHash })
      .session(session)
      .select('+tokenHash');
    if (!invitation) {
      throw new AppError('Invitation is invalid or has expired', 400);
    }
    if (invitation.status === INVITATION_STATUS.ACCEPTED) {
      throw new AppError('Invitation has already been used', 409);
    }
    if (invitation.status === INVITATION_STATUS.REVOKED) {
      throw new AppError('Invitation has been revoked', 403);
    }
    if (invitation.status === INVITATION_STATUS.EXPIRED || invitation.expiresAt < new Date()) {
      throw new AppError('Invitation has expired', 410);
    }
    standaloneChanges.invitationId = invitation._id;

    const org = await Organization.findById(invitation.organizationId).session(session);
    if (!org) {
      throw new AppError('Organization not found', 404);
    }
    if (Organization.isBlockedForInvitations(org.status)) {
      throw new AppError('This organization is not accepting invitations', 403);
    }

    // Resolve the target user: reuse an existing account or register a new one.
    let user;
    if (authenticatedUser) {
      user = await User.findById(authenticatedUser.id).session(session);
      if (!user) {
        throw new AppError('Account not found', 401);
      }
      if (normalizeEmail(user.email) !== normalizeEmail(invitation.email)) {
        throw new AppError('This invitation was issued for a different email account', 403);
      }
    } else {
      const regName = registration && registration.name ? String(registration.name).trim() : '';
      const regPassword = registration && registration.password ? String(registration.password) : '';
      if (!regName || !regPassword || regPassword.length < 8) {
        throw new AppError('Name and a password of at least 8 characters are required', 400);
      }
      const existingUser = await User.findOne({ email: invitation.email }).session(session);
      if (existingUser) {
        throw new AppError('An account with this email already exists. Please log in first.', 409);
      }
      // New accounts are always ordinary USER platform accounts; never SUPER_ADMIN.
      const [created] = await User.create(
        [
          {
            name: regName,
            email: invitation.email,
            password: regPassword,
            phone: null,
            platformRole: 'USER',
            role: ROLES.CUSTOMER,
            status: 'ACTIVE',
          },
        ],
        { session }
      );
      user = created;
      if (!session) standaloneChanges.userId = user._id;
    }

    if (!session) {
      const claimAt = new Date();
      const claimedInvitation = await OrganizationInvitation.findOneAndUpdate(
        {
          _id: invitation._id,
          status: INVITATION_STATUS.PENDING,
          expiresAt: { $gt: claimAt },
        },
        { $set: { status: INVITATION_STATUS.ACCEPTED, acceptedAt: claimAt } },
        { new: true, runValidators: true }
      );
      if (!claimedInvitation) {
        throw new AppError('Invitation has already been used or has expired', 409);
      }
      invitation.status = claimedInvitation.status;
      invitation.acceptedAt = claimedInvitation.acceptedAt;
      standaloneChanges.invitationClaimAt = claimedInvitation.acceptedAt;
      standaloneChanges.organizationId = org._id;
      standaloneChanges.previousOrganizationStatus = org.status;
    }

    // Create the membership (role/scope fixed from the invitation).
    const membershipData = {
      userId: user._id,
      organizationId: org._id,
      role: invitation.intendedRole,
      status: MEMBERSHIP_STATUS.ACTIVE,
      invitedBy: invitation.invitedBy,
      invitedAt: new Date(),
      activatedAt: new Date(),
    };
    if (invitation.intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER) {
      // Least-privilege fallback for legacy invitations recorded without an
      // explicit scope (BUG-19): never widen to ORG_WIDE by default.
      membershipData.managerScope = invitation.managerScope || MANAGER_SCOPE.SELECTED_BRANCHES;
      if (membershipData.managerScope === MANAGER_SCOPE.SELECTED_BRANCHES) {
        membershipData.branchIds = invitation.branchIds || [];
      }
    } else if (
      invitation.intendedRole === MEMBERSHIP_ROLES.BRANCH_MANAGER ||
      invitation.intendedRole === MEMBERSHIP_ROLES.STAFF
    ) {
      membershipData.branchIds = invitation.branchIds || [];
    }

    // Defensive guard for legacy invitations created before branch-scope
    // validation: never mint a scopeless operational membership (BUG-12).
    const acceptanceRequiresBranches =
      invitation.intendedRole === MEMBERSHIP_ROLES.STAFF ||
      invitation.intendedRole === MEMBERSHIP_ROLES.BRANCH_MANAGER ||
      (invitation.intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER &&
        (invitation.managerScope || MANAGER_SCOPE.SELECTED_BRANCHES) === MANAGER_SCOPE.SELECTED_BRANCHES);
    if (acceptanceRequiresBranches && (!membershipData.branchIds || membershipData.branchIds.length === 0)) {
      throw new AppError('This invitation has no branch scope and cannot be accepted. Ask an administrator to reissue it.', 400);
    }

    const [membership] = await OrganizationMembership.create([membershipData], { session });
    if (!session) standaloneChanges.membershipId = membership._id;

    // Keep the legacy User.organizationId in sync so org-scoped routes that
    // resolve the tenant from the user record (e.g. GET /organizations/my)
    // recognize the user as assigned to this organization.
    await User.findByIdAndUpdate(user._id, { organizationId: org._id }, { session });

    // Create branch assignments for branch-scoped roles.
    const branchIds = invitation.branchIds || [];
    for (const branchId of branchIds) {
      const assignments = await BranchAssignment.create(
        [
          {
            membershipId: membership._id,
            organizationId: org._id,
            branchId,
            serviceIds: invitation.serviceIds || [],
            counterIds: invitation.counterIds || [],
            status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
            assignedBy: invitation.invitedBy,
            assignedAt: new Date(),
          },
        ],
        { session }
      );
      if (!session) standaloneChanges.assignmentIds.push(assignments[0]._id);
    }

    // Organization lifecycle: owner acceptance moves PENDING → ONBOARDING.
    let orgChanged = false;
    if (
      invitation.intendedRole === MEMBERSHIP_ROLES.ORGANIZATION_OWNER &&
      org.status === ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION
    ) {
      org.status = ORGANIZATION_LIFECYCLE.ONBOARDING;
      await org.save({ session });
      orgChanged = true;
      if (!session && standaloneChanges.previousOrganizationStatus === null) {
        standaloneChanges.organizationId = org._id;
        standaloneChanges.previousOrganizationStatus = ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION;
      }
    }

    if (session) {
      invitation.status = INVITATION_STATUS.ACCEPTED;
      invitation.acceptedAt = new Date();
      await invitation.save({ session });
    }

    const membershipAudit = await auditService.recordAudit({
      actorId: user._id,
      organizationId: org._id,
      action: AUDIT_ACTIONS.MEMBERSHIP_CREATED,
      resourceType: 'OrganizationMembership',
      resourceId: membership._id,
      metadata: { intendedRole: invitation.intendedRole },
      session,
    });
    if (!session) standaloneChanges.auditIds.push(membershipAudit._id);
    const invitationAudit = await auditService.recordAudit({
      actorId: user._id,
      organizationId: org._id,
      action: AUDIT_ACTIONS.INVITATION_ACCEPTED,
      resourceType: 'OrganizationInvitation',
      resourceId: invitation._id,
      metadata: { email: invitation.email },
      session,
    });
    if (!session) standaloneChanges.auditIds.push(invitationAudit._id);
    if (orgChanged) {
      const organizationAudit = await auditService.recordAudit({
        actorId: user._id,
        organizationId: org._id,
        action: AUDIT_ACTIONS.ORGANIZATION_STATE_CHANGED,
        resourceType: 'Organization',
        resourceId: org._id,
        metadata: { from: ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION, to: ORGANIZATION_LIFECYCLE.ONBOARDING },
        session,
      });
      if (!session) standaloneChanges.auditIds.push(organizationAudit._id);
    }

    const safeUser = user.toSafeObject();
    return {
      user: safeUser,
      membership: { _id: membership._id, role: membership.role, status: membership.status },
      organization: { _id: org._id, status: org.status },
      status: invitation.status,
    };
    } catch (error) {
      if (session) throw error;

      const cleanupErrors = [];
      const cleanup = async (operation) => {
        try {
          await operation();
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      };
      if (standaloneChanges.auditIds.length) {
        await cleanup(() => AuditLog.deleteMany({ _id: { $in: standaloneChanges.auditIds } }));
      }
      if (standaloneChanges.membershipId) {
        await cleanup(() => BranchAssignment.deleteMany({ membershipId: standaloneChanges.membershipId }));
        await cleanup(() => OrganizationMembership.deleteOne({ _id: standaloneChanges.membershipId }));
      } else if (standaloneChanges.assignmentIds.length) {
        await cleanup(() => BranchAssignment.deleteMany({ _id: { $in: standaloneChanges.assignmentIds } }));
      }
      if (standaloneChanges.userId) {
        await cleanup(async () => {
          const membershipCount = await OrganizationMembership.countDocuments({ userId: standaloneChanges.userId });
          if (membershipCount === 0) await User.deleteOne({ _id: standaloneChanges.userId });
        });
      }
      if (standaloneChanges.organizationId && standaloneChanges.previousOrganizationStatus) {
        await cleanup(() => Organization.updateOne(
          { _id: standaloneChanges.organizationId, status: ORGANIZATION_LIFECYCLE.ONBOARDING },
          { $set: { status: standaloneChanges.previousOrganizationStatus } }
        ));
      }
      if (standaloneChanges.invitationClaimAt && cleanupErrors.length === 0) {
        await cleanup(async () => {
          const rollback = await OrganizationInvitation.updateOne({
            _id: standaloneChanges.invitationId,
            status: INVITATION_STATUS.ACCEPTED,
            acceptedAt: standaloneChanges.invitationClaimAt,
          }, { $set: { status: INVITATION_STATUS.PENDING, acceptedAt: null } });
          if (rollback.modifiedCount !== 1) {
            throw new Error('Standalone invitation claim could not be restored');
          }
        });
      }
      if (cleanupErrors.length) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          'Standalone invitation acceptance failed and compensation was incomplete'
        );
      }
      throw error;
    }
  });
};

// ── List / resend / revoke ────────────────────────────────────────────────

const listInvitations = async (actorMembership, actorScope) => {
  const organizationId = actorMembership.organizationId;
  const role = actorMembership.role;

  const query = { organizationId };

  if (role === MEMBERSHIP_ROLES.STAFF) {
    throw new AppError('You are not permitted to view invitations', 403);
  }

  if (role === MEMBERSHIP_ROLES.BRANCH_MANAGER) {
    const owned = (actorScope && actorScope.branches) || [];
    // Invitations with empty branchIds are org-wide and must NOT be visible
    // to branch-scoped viewers (BUG-19).
    query.branchIds = { $in: owned };
  } else if (
    role === MEMBERSHIP_ROLES.ORGANIZATION_MANAGER &&
    !(actorScope && actorScope.orgWide)
  ) {
    const owned = (actorScope && actorScope.branches) || [];
    query.branchIds = { $in: owned };
  }
  // OWNER and ORG_WIDE managers see all invitations in the organization.

  const invitations = await OrganizationInvitation.find(query).sort({ createdAt: -1 });
  return invitations.map(sanitizeInvitation);
};

const assertCanManageInvitation = async ({ invitationId, actorMembership, actorScope }) => {
  const invitation = await OrganizationInvitation.findById(invitationId);
  if (!invitation || String(invitation.organizationId) !== String(actorMembership.organizationId)) {
    throw new AppError('Invitation not found', 404);
  }
  const scope = {
    managerScope: invitation.managerScope,
    branchIds: invitation.branchIds,
    serviceIds: invitation.serviceIds,
    counterIds: invitation.counterIds,
  };
  if (!canGrant(actorMembership.role, actorScope, invitation.intendedRole, scope)) {
    throw new AppError('You are not permitted to manage this invitation', 403);
  }
  return invitation;
};

const resendInvitation = async ({ invitationId, actorMembership, actorScope, actorUser }) => {
  const invitation = await assertCanManageInvitation({ invitationId, actorMembership, actorScope });
  if (invitation.status !== INVITATION_STATUS.PENDING) {
    throw new AppError('Only pending invitations can be resent', 400);
  }
  const { token, tokenHash } = await issueToken();
  invitation.tokenHash = tokenHash;
  invitation.expiresAt = new Date(Date.now() + config.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000);
  await invitation.save();

  await auditService.recordAudit({
    actorId: actorMembership ? actorMembership.userId : actorUser._id,
    organizationId: invitation.organizationId,
    action: AUDIT_ACTIONS.INVITATION_RESENT,
    resourceType: 'OrganizationInvitation',
    resourceId: invitation._id,
    metadata: { email: invitation.email, intendedRole: invitation.intendedRole },
  });

  const delivery = await mailer.deliverInvitation({ invitation, token });
  return { invitation: sanitizeInvitation(invitation), delivery };
};

const revokeInvitation = async ({ invitationId, actorMembership, actorScope, actorUser }) => {
  const invitation = await assertCanManageInvitation({ invitationId, actorMembership, actorScope });
  if (invitation.status !== INVITATION_STATUS.PENDING) {
    throw new AppError('Only pending invitations can be revoked', 400);
  }
  invitation.status = INVITATION_STATUS.REVOKED;
  invitation.revokedAt = new Date();
  await invitation.save();

  await auditService.recordAudit({
    actorId: actorMembership ? actorMembership.userId : actorUser._id,
    organizationId: invitation.organizationId,
    action: AUDIT_ACTIONS.INVITATION_REVOKED,
    resourceType: 'OrganizationInvitation',
    resourceId: invitation._id,
    metadata: { email: invitation.email, intendedRole: invitation.intendedRole },
  });

  return { invitation: sanitizeInvitation(invitation) };
};

module.exports = {
  generateInvitationToken,
  hashToken,
  safeEquals,
  normalizeEmail,
  canGrant,
  issueToken,
  createOrganizationWithOwner,
  createInvitation,
  acceptInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  sanitizeInvitation,
};
