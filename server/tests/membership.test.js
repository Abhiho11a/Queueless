const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const {
  validateBranchAssignmentIntegrity,
  createBranchAssignment,
} = require('../src/services/membership.service');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
  INVITATION_STATUS,
} = require('../src/constants');

let mongoServer;
let org;
let org2;
let branch;
let branchOther; // second branch in org
let branch2; // branch in org2
let dept;
let service;
let serviceOtherBranch; // service under branchOther
let counter;
let counterOtherBranch; // counter under branchOther

const isDuplicateKey = (err) => err && err.code === 11000;

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  // Build indexes explicitly. Unique/partial-unique constraints (e.g. the
  // one-active-owner rule) are enforced by MongoDB indexes, and Mongoose builds
  // them asynchronously; tests must await Model.init() so the constraints are
  // guaranteed to be active before any insert.
  await Promise.all([
    OrganizationMembership.init(),
    BranchAssignment.init(),
    OrganizationInvitation.init(),
  ]);

  org = await Organization.create({ name: 'Org One', slug: 'org-one', industryType: 'HEALTHCARE' });
  org2 = await Organization.create({ name: 'Org Two', slug: 'org-two', industryType: 'EDUCATION' });

  branch = await Branch.create({ organizationId: org._id, name: 'Branch A', code: 'BR-A' });
  branchOther = await Branch.create({ organizationId: org._id, name: 'Branch B', code: 'BR-B' });
  branch2 = await Branch.create({ organizationId: org2._id, name: 'Branch Two A', code: 'BR2-A' });

  dept = await Department.create({ organizationId: org._id, branchId: branch._id, name: 'Dept', code: 'DEPT' });
  service = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Svc A', prefix: 'SVA' });
  serviceOtherBranch = await Service.create({
    organizationId: org._id,
    branchId: branchOther._id,
    departmentId: dept._id,
    name: 'Svc B',
    prefix: 'SVB',
  });
  counter = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    counterNumber: 'C1',
    supportedServiceIds: [service._id],
  });
  counterOtherBranch = await Counter.create({
    organizationId: org._id,
    branchId: branchOther._id,
    departmentId: dept._id,
    counterNumber: 'C2',
  });
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ========================================================================
// OrganizationMembership
// ========================================================================
test('creates a valid ORGANIZATION_OWNER membership', async () => {
  const m = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  assert.equal(m.role, 'ORGANIZATION_OWNER');
  assert.equal(m.status, 'ACTIVE');
});

test('creates a valid ORGANIZATION_MANAGER membership (ORG_WIDE)', async () => {
  const m = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE,
    managerScope: MANAGER_SCOPE.ORG_WIDE,
  });
  assert.equal(m.role, 'ORGANIZATION_MANAGER');
  assert.equal(m.managerScope, 'ORG_WIDE');
});

test('creates a valid BRANCH_MANAGER membership with branch scope', async () => {
  const m = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.BRANCH_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE,
    branchIds: [branch._id],
  });
  assert.equal(m.role, 'BRANCH_MANAGER');
});

test('creates a valid STAFF membership', async () => {
  const m = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  assert.equal(m.role, 'STAFF');
});

test('rejects invalid role values (aliases are banned)', async () => {
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: new mongoose.Types.ObjectId(),
        organizationId: org._id,
        role: 'OWNER',
      }),
    /not a valid organizational role/
  );
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: new mongoose.Types.ObjectId(),
        organizationId: org._id,
        role: 'QUEUE_STAFF',
      }),
    /not a valid organizational role/
  );
});

test('rejects a manager membership without managerScope', async () => {
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: new mongoose.Types.ObjectId(),
        organizationId: org._id,
        role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      }),
    /managerScope is required/
  );
});

test('rejects SELECTED_BRANCHES manager with empty branchIds', async () => {
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: new mongoose.Types.ObjectId(),
        organizationId: org._id,
        role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
        managerScope: MANAGER_SCOPE.SELECTED_BRANCHES,
        branchIds: [],
      }),
    /branchIds must be non-empty/
  );
});

test('rejects missing required references (no organizationId)', async () => {
  await assert.rejects(
    () => OrganizationMembership.create({ userId: new mongoose.Types.ObjectId(), role: 'STAFF' }),
    /Organization ID is required/
  );
});

test('rejects duplicate user + organization membership', async () => {
  const uid = new mongoose.Types.ObjectId();
  await OrganizationMembership.create({
    userId: uid,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: uid,
        organizationId: org._id,
        role: MEMBERSHIP_ROLES.STAFF,
        status: MEMBERSHIP_STATUS.ACTIVE,
      }),
    (err) => isDuplicateKey(err)
  );
});

test('allows a user to hold memberships in different organizations', async () => {
  const uid = new mongoose.Types.ObjectId();
  await OrganizationMembership.create({
    userId: uid,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  const m2 = await OrganizationMembership.create({
    userId: uid,
    organizationId: org2._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  assert.equal(String(m2.organizationId), String(org2._id));
});

test('enforces at most one ACTIVE owner per organization', async () => {
  await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org2._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await assert.rejects(
    () =>
      OrganizationMembership.create({
        userId: new mongoose.Types.ObjectId(),
        organizationId: org2._id,
        role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
        status: MEMBERSHIP_STATUS.ACTIVE,
      }),
    (err) => isDuplicateKey(err)
  );
});

test('allows an INACTIVE historical owner to coexist with an ACTIVE owner', async () => {
  // Fresh org: no pre-existing ACTIVE owner (org already has one from earlier tests).
  const freshOrg = await Organization.create({ name: 'Fresh Org', slug: 'fresh-org', industryType: 'OTHER' });
  const active = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: freshOrg._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  assert.equal(active.status, 'ACTIVE');
  const inactive = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: freshOrg._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.INACTIVE,
  });
  assert.equal(inactive.status, 'INACTIVE');
});

// ========================================================================
// BranchAssignment
// ========================================================================
const makeActiveStaffMembership = async (orgId) =>
  OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: orgId,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });

test('creates a valid branch assignment', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const a = await createBranchAssignment({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch._id,
    serviceIds: [service._id],
    counterIds: [counter._id],
  });
  assert.equal(String(a.organizationId), String(org._id));
  assert.equal(String(a.branchId), String(branch._id));
  assert.equal(a.status, 'ACTIVE');
});

test('creates multiple branch assignments for one membership (multi-branch)', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const a1 = await createBranchAssignment({ membershipId: membership._id, organizationId: org._id, branchId: branch._id });
  const a2 = await createBranchAssignment({ membershipId: membership._id, organizationId: org._id, branchId: branchOther._id });
  assert.ok(a1._id);
  assert.ok(a2._id);
  assert.notEqual(String(a1.branchId), String(a2.branchId));
});

test('rejects an assignment whose branch belongs to a different organization', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const res = await validateBranchAssignmentIntegrity({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch2._id, // branch of org2
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /Branch not found or belongs to a different organization/);
});

test('rejects an assignment whose organizationId mismatches the membership', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const res = await validateBranchAssignmentIntegrity({
    membershipId: membership._id,
    organizationId: org2._id, // wrong org
    branchId: branch._id,
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /does not match membership organizationId/);
});

test('rejects services belonging to a different branch', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const res = await validateBranchAssignmentIntegrity({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch._id,
    serviceIds: [serviceOtherBranch._id], // service under branchOther
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /services do not belong to the assigned branch/);
});

test('rejects counters belonging to a different branch', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const res = await validateBranchAssignmentIntegrity({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch._id,
    counterIds: [counterOtherBranch._id], // counter under branchOther
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /counters do not belong to the assigned branch/);
});

test('rejects invalid validity periods (validUntil <= validFrom)', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  await assert.rejects(
    () =>
      createBranchAssignment({
        membershipId: membership._id,
        organizationId: org._id,
        branchId: branch._id,
        validFrom: new Date('2025-01-10'),
        validUntil: new Date('2025-01-01'),
      }),
    /validUntil must be later than validFrom/
  );
});

test('rejects a new ACTIVE assignment for an INACTIVE membership', async () => {
  const membership = await OrganizationMembership.create({
    userId: new mongoose.Types.ObjectId(),
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.INACTIVE,
  });
  const res = await validateBranchAssignmentIntegrity({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch._id,
    status: 'ACTIVE',
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /not ACTIVE/);
});

test('an INACTIVE assignment on an ACTIVE membership is permitted', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const a = await createBranchAssignment({
    membershipId: membership._id,
    organizationId: org._id,
    branchId: branch._id,
    status: 'INACTIVE',
  });
  assert.equal(a.status, 'INACTIVE');
});

test('assignment-specific deactivation does not deactivate the membership', async () => {
  const membership = await makeActiveStaffMembership(org._id);
  const a = await createBranchAssignment({ membershipId: membership._id, organizationId: org._id, branchId: branch._id });
  a.status = 'INACTIVE';
  await a.save();
  const reloaded = await OrganizationMembership.findById(membership._id);
  assert.equal(reloaded.status, 'ACTIVE');
});

// ========================================================================
// OrganizationInvitation
// ========================================================================
const tokenHash = () => 'a'.repeat(64); // deterministic fake SHA-256 for tests

test('creates valid invitation records for all four roles', async () => {
  for (const role of Object.values(MEMBERSHIP_ROLES)) {
    const inv = await OrganizationInvitation.create({
      organizationId: org._id,
      email: `${role.toLowerCase()}@example.com`,
      invitedBy: new mongoose.Types.ObjectId(),
      intendedRole: role,
      tokenHash: tokenHash() + role,
      expiresAt: new Date(Date.now() + 72 * 3600 * 1000),
    });
    assert.equal(inv.intendedRole, role);
    assert.equal(inv.status, 'PENDING');
  }
});

test('rejects an invalid intended role', async () => {
  await assert.rejects(
    () =>
      OrganizationInvitation.create({
        organizationId: org._id,
        email: 'bad@example.com',
        invitedBy: new mongoose.Types.ObjectId(),
        intendedRole: 'OWNER',
        tokenHash: tokenHash(),
        expiresAt: new Date(Date.now() + 3600 * 1000),
      }),
    /not a valid intended role/
  );
});

test('rejects a missing token hash', async () => {
  await assert.rejects(
    () =>
      OrganizationInvitation.create({
        organizationId: org._id,
        email: 'nohash@example.com',
        invitedBy: new mongoose.Types.ObjectId(),
        intendedRole: 'STAFF',
        expiresAt: new Date(Date.now() + 3600 * 1000),
      }),
    /Token hash is required/
  );
});

test('rejects a missing expiry', async () => {
  await assert.rejects(
    () =>
      OrganizationInvitation.create({
        organizationId: org._id,
        email: 'noexpiry@example.com',
        invitedBy: new mongoose.Types.ObjectId(),
        intendedRole: 'STAFF',
        tokenHash: tokenHash(),
      }),
    /Expiry is required/
  );
});

test('enforces unique token hashes (single-use lookup)', async () => {
  const token = tokenHash() + 'unique';
  await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'first@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: token,
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  await assert.rejects(
    () =>
      OrganizationInvitation.create({
        organizationId: org._id,
        email: 'second@example.com',
        invitedBy: new mongoose.Types.ObjectId(),
        intendedRole: 'STAFF',
        tokenHash: token,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      }),
    (err) => isDuplicateKey(err)
  );
});

test('enforces at most one PENDING invitation per (email, organization)', async () => {
  await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'pending@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: tokenHash() + 'p1',
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  // Second PENDING (even different role) for same email+org is rejected.
  await assert.rejects(
    () =>
      OrganizationInvitation.create({
        organizationId: org._id,
        email: 'pending@example.com',
        invitedBy: new mongoose.Types.ObjectId(),
        intendedRole: 'ORGANIZATION_MANAGER',
        tokenHash: tokenHash() + 'p2',
        expiresAt: new Date(Date.now() + 3600 * 1000),
      }),
    (err) => isDuplicateKey(err)
  );
});

test('accepts a non-PENDING invitation for the same email+org', async () => {
  await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'accepted@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: tokenHash() + 'acc1',
    status: INVITATION_STATUS.ACCEPTED,
    acceptedAt: new Date(),
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  const second = await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'accepted@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: tokenHash() + 'acc2',
    status: INVITATION_STATUS.PENDING,
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  assert.equal(second.status, 'PENDING');
});

test('represents EXPIRED / REVOKED / ACCEPTED statuses correctly', async () => {
  const makeInv = (email, status, overrides = {}) =>
    OrganizationInvitation.create({
      organizationId: org._id,
      email,
      invitedBy: new mongoose.Types.ObjectId(),
      intendedRole: 'STAFF',
      tokenHash: tokenHash() + email,
      status,
      expiresAt: new Date(Date.now() + 3600 * 1000),
      ...overrides,
    });

  const expired = await makeInv('expired@example.com', INVITATION_STATUS.EXPIRED);
  const revoked = await makeInv('revoked@example.com', INVITATION_STATUS.REVOKED);
  const accepted = await makeInv('accepted2@example.com', INVITATION_STATUS.ACCEPTED, { acceptedAt: new Date() });

  assert.equal(expired.status, 'EXPIRED');
  assert.equal(revoked.status, 'REVOKED');
  assert.equal(revoked.revokedAt, null);
  assert.equal(accepted.status, 'ACCEPTED');
  assert.ok(accepted.acceptedAt);
});

test('does not expose the token hash on reads or JSON serialization', async () => {
  const inv = await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'hidden@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: tokenHash() + 'hidden',
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  const fromDb = await OrganizationInvitation.findById(inv._id).lean();
  assert.equal(fromDb.tokenHash, undefined); // select:false
  const serialized = inv.toJSON();
  assert.equal(serialized.tokenHash, undefined);
  assert.equal('tokenHash' in serialized, false);
});

// ========================================================================
// Organization compatibility (no migration, existing statuses preserved)
// ========================================================================
test('existing Organization documents remain readable (ACTIVE + INACTIVE)', async () => {
  const active = await Organization.findOne({ _id: org._id }).lean();
  assert.equal(active.status, 'ACTIVE');
  const inactive = await Organization.create({ name: 'Legacy Inactive', slug: 'legacy-inactive', status: 'INACTIVE' });
  assert.equal(inactive.status, 'INACTIVE');
});

test('membership operations do not mutate or migrate Organization records', async () => {
  const before = await Organization.findOne({ _id: org._id }).lean();
  const membership = await makeActiveStaffMembership(org._id);
  await createBranchAssignment({ membershipId: membership._id, organizationId: org._id, branchId: branch._id });
  await OrganizationInvitation.create({
    organizationId: org._id,
    email: 'nomigrate@example.com',
    invitedBy: new mongoose.Types.ObjectId(),
    intendedRole: 'STAFF',
    tokenHash: tokenHash() + 'nomigrate',
    expiresAt: new Date(Date.now() + 3600 * 1000),
  });
  const after = await Organization.findOne({ _id: org._id }).lean();
  assert.deepEqual(after, before); // untouched
  assert.ok(!('lifecycleState' in after));
});
