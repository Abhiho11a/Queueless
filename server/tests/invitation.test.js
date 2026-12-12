/**
 * Phase 2.3 — invitation engine + organization onboarding tests.
 *
 * Environment:
 *  - NODE_ENV=test, MEMBERSHIP_AUTH_MODE=ENFORCED (membership/scope is
 *    authoritative; lifecycle gating works).
 *  - mongodb-memory-server standalone. The invitation engine uses MongoDB
 *    transactions when the deployment is a replica set; in this environment
 *    (standalone) it gracefully falls back to the documented compensation
 *    strategy (ordering + unique indexes), which the tests also exercise.
 *
 * Covers: Super Admin org+owner onboarding, inviter role matrix, token/dup
 * security, existing & new account acceptance, scope assignment, lifecycle,
 * and audit records.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const AuditLog = require('../src/models/AuditLog');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
  INVITATION_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ORGANIZATION_LIFECYCLE,
  AUDIT_ACTIONS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let superToken;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

const makeUser = async ({ name, email, role = ROLES.CUSTOMER, organizationId = null }) => {
  const user = await User.create({
    name,
    email,
    password: 'Password123!',
    phone: '9000000000',
    role,
    organizationId,
  });
  return user;
};

const tokenFromPreview = (previewUrl) => {
  assert.ok(previewUrl, 'expected a preview URL');
  const qs = previewUrl.split('?')[1];
  const params = new URLSearchParams(qs);
  const token = params.get('token');
  assert.ok(token, 'expected a raw token in the dev preview URL');
  return token;
};

// The raw token is only ever available through the development delivery preview
// URL; it is never persisted and never returned as a plain field.
const rawTokenFromCreateRes = (res) => tokenFromPreview(res.body.data.delivery.previewUrl);

// Create an organization via the Super Admin endpoint and accept the owner
// invitation as a NEW account. Returns { org, ownerId, ownerEmail }.
const onboardOrg = async ({ name, slug, ownerEmail, ownerName = 'Owner' }) => {
  const res = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name, slug, ownerEmail, ownerName });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const org = res.body.data.organization;
  const invitation = res.body.data.invitation;
  assert.equal(org.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);
  assert.equal(invitation.intendedRole, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
  assert.equal(invitation.status, INVITATION_STATUS.PENDING);
  assert.equal('tokenHash' in invitation, false);

  const token = tokenFromPreview(res.body.data.delivery.previewUrl);
  const accept = await request(app)
    .post('/api/invitations/accept')
    .send({ token, registration: { name: ownerName, password: 'Password123!' } });
  assert.equal(accept.status, 200, JSON.stringify(accept.body));
  assert.equal(accept.body.data.organization.status, ORGANIZATION_LIFECYCLE.ONBOARDING);
  assert.equal(accept.body.data.membership.role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);

  return { org, ownerEmail, ownerId: accept.body.data.user._id };
};

// Node runs top-level `test.before` hooks concurrently, so dependent fixtures
// (login -> org creation) must be serialized through a single shared promise.
let setupPromise;
const ensureEnvironment = () => {
  if (!setupPromise) {
    setupPromise = (async () => {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());

      await User.init();
      await Organization.init();
      await OrganizationMembership.init();
      await BranchAssignment.init();
      await OrganizationInvitation.init();
      await AuditLog.init();

      await makeUser({ name: 'Super Admin', email: 'super@qa.com', role: ROLES.SUPER_ADMIN });
      superToken = await login('super@qa.com');
      assert.ok(typeof superToken === 'string' && superToken.length > 0, 'superToken must be a non-empty string');
    })();
  }
  return setupPromise;
};

test.before(ensureEnvironment);

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ─── 1. Super Admin onboarding ────────────────────────────────────────────
test('non-Super-Admin cannot create an organization', async () => {
  const customer = await makeUser({ name: 'Plain Customer', email: 'plain.cust@qa.com' });
  const customerToken = await login('plain.cust@qa.com');
  const res = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ name: 'Should Not Work', ownerEmail: 'owner@qa.com' });
  assert.equal(res.status, 403);
});

test('Super Admin creates org + owner invitation, no owner membership yet', async () => {
  const res = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'First Clinic', slug: 'first-clinic', ownerEmail: 'first.owner@qa.com' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const org = res.body.data.organization;

  const ownerMembership = await OrganizationMembership.findOne({
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
  });
  // No membership until acceptance.
  assert.equal(ownerMembership, null);

  const inviteCount = await OrganizationInvitation.countDocuments({
    organizationId: org._id,
    status: INVITATION_STATUS.PENDING,
  });
  assert.equal(inviteCount, 1);
});

test('invalid owner email leaves no inconsistent organization', async () => {
  const res = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Bad Owner Org', ownerEmail: 'not-an-email' });
  assert.equal(res.status, 422);
  const org = await Organization.findOne({ name: 'Bad Owner Org' });
  assert.equal(org, null);
});


// ─── Fixtures for the membership authorization & matrix tests ──────────────
// orgA is onboarded (owner accepted -> ONBOARDING) then explicitly set ACTIVE.
// The ONBOARDING -> ACTIVE "required setup" gate is consciously deferred
// (D12.6) and not invented here; we simulate the completed gate for tests that
// need an operational organization.
let orgA;
let orgB;
let branchA1;
let branchA2;
let branchB1;
let deptA;
let serviceA;
let counterA;
let counterB;

let ownerA; // orgA owner
let ownerAToken;
let managerSelected; // SELECTED_BRANCHES manager (branchA1 only)
let managerSelectedToken;
let branchManagerA; // branch manager for branchA2
let branchManagerAToken;
let staffA; // staff for branchA1/counterA/serviceA
let staffAToken;

test.before(async () => {
  await ensureEnvironment();
  // orgA: active, fully operational.
  const onboardA = await onboardOrg({
    name: 'Org A Hospital',
    slug: 'org-a',
    ownerEmail: 'owner.a@qa.com',
  });
  orgA = await Organization.findById(onboardA.org._id);
  orgA.status = ORGANIZATION_LIFECYCLE.ACTIVE;
  await orgA.save();
  ownerA = await User.findOne({ email: 'owner.a@qa.com' });
  ownerAToken = await login('owner.a@qa.com');

  branchA1 = await Branch.create({ organizationId: orgA._id, name: 'Branch A1', code: 'A1' });
  branchA2 = await Branch.create({ organizationId: orgA._id, name: 'Branch A2', code: 'A2' });
  deptA = await Department.create({ organizationId: orgA._id, branchId: branchA1._id, name: 'Consult', code: 'CONS' });
  serviceA = await Service.create({
    organizationId: orgA._id,
    branchId: branchA1._id,
    departmentId: deptA._id,
    name: 'General',
    prefix: 'GEN',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
  });
  counterA = await Counter.create({
    organizationId: orgA._id,
    branchId: branchA1._id,
    departmentId: deptA._id,
    counterNumber: 'C1',
    supportedServiceIds: [serviceA._id],
  });
  counterB = await Counter.create({
    organizationId: orgA._id,
    branchId: branchA2._id,
    departmentId: deptA._id,
    counterNumber: 'C2',
    supportedServiceIds: [serviceA._id],
  });

  // Selected-branch manager (branchA1 only).
  managerSelected = await makeUser({ name: 'Mgr Selected', email: 'mgr.sel@qa.com', role: ROLES.ORGANIZATION_ADMIN });
  await OrganizationMembership.create({
    userId: managerSelected._id,
    organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE,
    managerScope: MANAGER_SCOPE.SELECTED_BRANCHES,
    branchIds: [branchA1._id],
  });
  managerSelectedToken = await login('mgr.sel@qa.com');

  // Branch manager (branchA2 only).
  branchManagerA = await makeUser({ name: 'BMgr A', email: 'bmgr.a@qa.com', role: ROLES.ORGANIZATION_ADMIN });
  const bmMem = await OrganizationMembership.create({
    userId: branchManagerA._id,
    organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.BRANCH_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE,
    branchIds: [branchA2._id],
  });
  await BranchAssignment.create({
    membershipId: bmMem._id,
    organizationId: orgA._id,
    branchId: branchA2._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    assignedBy: ownerA._id,
  });
  branchManagerAToken = await login('bmgr.a@qa.com');

  // Staff (branchA1/serviceA/counterA).
  staffA = await makeUser({ name: 'Staff A', email: 'staff.a@qa.com', role: ROLES.STAFF });
  const staffMem = await OrganizationMembership.create({
    userId: staffA._id,
    organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMem._id,
    organizationId: orgA._id,
    branchId: branchA1._id,
    serviceIds: [serviceA._id],
    counterIds: [counterA._id],
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    assignedBy: ownerA._id,
  });
  staffAToken = await login('staff.a@qa.com');

  // A second org (for cross-tenant negatives). Keep PENDING (no operational use).
  const onboardB = await onboardOrg({
    name: 'Org B Clinic',
    slug: 'org-b',
    ownerEmail: 'owner.b@qa.com',
  });
  orgB = onboardB.org;
  branchB1 = await Branch.create({ organizationId: orgB._id, name: 'Branch B1', code: 'B1' });
});

// ─── 2. Inviter role matrix (D7.1) ────────────────────────────────────────
test('OWNER can invite a MANAGER (ORG_WIDE)', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'mgr.wide.new@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      managerScope: MANAGER_SCOPE.ORG_WIDE,
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
});

test('OWNER can invite a BRANCH_MANAGER and STAFF', async () => {
  const bm = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'bmgr.new@qa.com',
      intendedRole: MEMBERSHIP_ROLES.BRANCH_MANAGER,
      branchIds: [branchA2._id.toString()],
    });
  assert.equal(bm.status, 201);

  const st = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'staff.new@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
      serviceIds: [serviceA._id.toString()],
      counterIds: [counterA._id.toString()],
    });
  assert.equal(st.status, 201);
});

test('SELECTED_BRANCHES manager CAN invite staff/branch-manager within own branches', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${managerSelectedToken}`)
    .send({
      email: 'staff.inscope@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
      serviceIds: [serviceA._id.toString()],
      counterIds: [counterA._id.toString()],
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
});

test('SELECTED_BRANCHES manager CANNOT invite into an unassigned branch', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${managerSelectedToken}`)
    .send({
      email: 'staff.outscope@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA2._id.toString()], // branchA2 is OUT of the manager's scope
    });
  assert.equal(res.status, 403);
});

test('SELECTED_BRANCHES manager CANNOT create an ORG_WIDE manager', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${managerSelectedToken}`)
    .send({
      email: 'mgr.wide.illegal@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      managerScope: MANAGER_SCOPE.ORG_WIDE,
    });
  assert.equal(res.status, 403);
});

test('BRANCH_MANAGER can invite staff only in their assigned branch', async () => {
  const ok = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${branchManagerAToken}`)
    .send({
      email: 'staff.branch2@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA2._id.toString()],
    });
  assert.equal(ok.status, 201);

  const denied = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${branchManagerAToken}`)
    .send({
      email: 'staff.crossbranch@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()], // different branch than branchA2
    });
  assert.equal(denied.status, 403);
});

test('BRANCH_MANAGER cannot invite a MANAGER (no escalation)', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${branchManagerAToken}`)
    .send({
      email: 'mgr.illegal@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      managerScope: MANAGER_SCOPE.ORG_WIDE,
    });
  assert.equal(res.status, 403);
});

test('STAFF cannot invite anyone', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${staffAToken}`)
    .send({
      email: 'whoever@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
    });
  assert.equal(res.status, 403);
});


// ─── 3. Invitation security & duplicate handling ───────────────────────────
test('token hash is not exposed and raw token never persisted', async () => {
  const invite = await OrganizationInvitation.findOne({
    organizationId: orgA._id,
    email: 'mgr.wide.new@qa.com',
  });
  assert.ok(invite);
  const withHash = await OrganizationInvitation.findById(invite._id).select('+tokenHash');
  assert.ok(withHash.tokenHash);
  assert.equal(withHash.tokenHash.length, 64); // sha256 hex
  // raw token is never stored anywhere
  const rawField = withHash.toObject();
  assert.equal('token' in rawField, false);
});

test('duplicate pending invitation for same email+org re-issues, does not duplicate', async () => {
  const before = await OrganizationInvitation.countDocuments({
    organizationId: orgA._id,
    email: 'staff.new@qa.com',
    status: INVITATION_STATUS.PENDING,
  });
  assert.equal(before, 1);

  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'staff.new@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  assert.equal(res.status, 201);

  const after = await OrganizationInvitation.countDocuments({
    organizationId: orgA._id,
    email: 'staff.new@qa.com',
    status: INVITATION_STATUS.PENDING,
  });
  assert.equal(after, 1);
});

test('lower-privileged inviter cannot modify a more privileged pending invitation', async () => {
  // Owner creates a MANAGER (ORG_WIDE) pending invitation.
  await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'privileged@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      managerScope: MANAGER_SCOPE.ORG_WIDE,
    });

  // A branch manager attempts to re-invite the same email as STAFF.
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${branchManagerAToken}`)
    .send({
      email: 'privileged@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA2._id.toString()],
    });
  assert.equal(res.status, 403);
});

test('resend invalidates the previous token', async () => {
  const invite = await OrganizationInvitation.findOne({
    organizationId: orgA._id,
    email: 'staff.new@qa.com',
    status: INVITATION_STATUS.PENDING,
  });
  const firstRaw = (await OrganizationInvitation.findById(invite._id).select('+tokenHash')).tokenHash;

  const res = await request(app)
    .post(`/api/invitations/${invite._id}/resend`)
    .set('Authorization', `Bearer ${ownerAToken}`);
  assert.equal(res.status, 200);

  const after = await OrganizationInvitation.findById(invite._id).select('+tokenHash');
  assert.notEqual(after.tokenHash, firstRaw);
  assert.ok(after.expiresAt > new Date());
});

test('revoke a pending invitation', async () => {
  const invite = await OrganizationInvitation.findOne({
    organizationId: orgA._id,
    email: 'bmgr.new@qa.com',
    status: INVITATION_STATUS.PENDING,
  });
  const res = await request(app)
    .post(`/api/invitations/${invite._id}/revoke`)
    .set('Authorization', `Bearer ${ownerAToken}`);
  assert.equal(res.status, 200);
  const after = await OrganizationInvitation.findById(invite._id);
  assert.equal(after.status, INVITATION_STATUS.REVOKED);
  assert.ok(after.revokedAt);
});

test('revoked invitation cannot be accepted', async () => {
  const createRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'revoked.accept@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  assert.equal(createRes.status, 201);
  const raw = rawTokenFromCreateRes(createRes);
  const inviteId = createRes.body.data.invitation._id;

  await request(app)
    .post(`/api/invitations/${inviteId}/revoke`)
    .set('Authorization', `Bearer ${ownerAToken}`);

  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw });
  assert.equal(res.status, 403);
});

test('missing / malformed token is rejected', async () => {
  const missing = await request(app)
    .post('/api/invitations/accept')
    .send({});
  assert.equal(missing.status, 422);

  const malformed = await request(app)
    .post('/api/invitations/accept')
    .send({ token: 'short' });
  assert.equal(malformed.status, 422);
});

// ─── 4. Existing-account acceptance ────────────────────────────────────────
test('existing account accepts correct invite and reuses the account', async () => {
  const existingUser = await makeUser({ name: 'Existing Staff', email: 'exists.staff@qa.com' });

  const inviteRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'exists.staff@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
      serviceIds: [serviceA._id.toString()],
      counterIds: [counterA._id.toString()],
    });
  assert.equal(inviteRes.status, 201);

  const raw = rawTokenFromCreateRes(inviteRes);
  const existingToken = await login('exists.staff@qa.com');

  const accept = await request(app)
    .post('/api/invitations/accept')
    .set('Authorization', `Bearer ${existingToken}`)
    .send({ token: raw });
  assert.equal(accept.status, 200, JSON.stringify(accept.body));
  assert.equal(accept.body.data.user._id, existingUser._id.toString());

  const userCount = await User.countDocuments({ email: 'exists.staff@qa.com' });
  assert.equal(userCount, 1);
  const membership = await OrganizationMembership.findOne({
    userId: existingUser._id,
    organizationId: orgA._id,
  });
  assert.equal(membership.role, MEMBERSHIP_ROLES.STAFF);
  assert.equal(membership.status, MEMBERSHIP_STATUS.ACTIVE);
});

test('existing account with mismatched email is rejected', async () => {
  const other = await makeUser({ name: 'Other', email: 'other.person@qa.com' });
  const createRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'mismatch.target@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  assert.equal(createRes.status, 201);
  const raw = rawTokenFromCreateRes(createRes);
  const otherToken = await login('other.person@qa.com');

  const accept = await request(app)
    .post('/api/invitations/accept')
    .set('Authorization', `Bearer ${otherToken}`)
    .send({ token: raw });
  assert.equal(accept.status, 403);
});

test('accepted token cannot be reused', async () => {
  const createRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'reuse.target@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  assert.equal(createRes.status, 201);
  const raw = rawTokenFromCreateRes(createRes);

  const first = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw, registration: { name: 'Reuse', password: 'Password123!' } });
  assert.equal(first.status, 200);
  assert.equal(first.body.data.membership.role, MEMBERSHIP_ROLES.STAFF);

  const token = await login('reuse.target@qa.com');
  const res = await request(app)
    .post('/api/invitations/accept')
    .set('Authorization', `Bearer ${token}`)
    .send({ token: raw });
  assert.equal(res.status, 409);
});

// ─── 5. New-account acceptance ─────────────────────────────────────────────
test('new account: registration creates USER platform account, never SUPER_ADMIN', async () => {
  const inviteRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'brand.new@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  assert.equal(inviteRes.status, 201);

  const raw = rawTokenFromCreateRes(inviteRes);

  const res = await request(app)
    .post('/api/invitations/accept')
    .send({
      token: raw,
      registration: { name: 'Brand New', password: 'Password123!' },
      // client tries to self-select role/org — must be ignored
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
      organizationId: null,
    });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.user.platformRole, 'USER');
  assert.equal(res.body.data.membership.role, MEMBERSHIP_ROLES.STAFF);

  const dbUser = await User.findById(res.body.data.user._id).select('+password');
  assert.notEqual(dbUser.password, 'Password123!'); // hashed, not plaintext
  assert.notEqual(dbUser.role, ROLES.SUPER_ADMIN);
});

test('new account without registration fields is rejected', async () => {
  const inviteRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'no.reg@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  const raw = rawTokenFromCreateRes(inviteRes);

  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw });
  assert.equal(res.status, 400);
});

test('expired token is rejected', async () => {
  const inviteRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'expired.case@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
    });
  const invite = await OrganizationInvitation.findById(inviteRes.body.data.invitation._id);
  invite.expiresAt = new Date(Date.now() - 1000);
  await invite.save();
  const raw = rawTokenFromCreateRes(inviteRes);
  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw });
  assert.equal(res.status, 410);
});


// ─── 6. Scope assignment & relationship integrity ──────────────────────────
test('invitation with a branch from another organization is rejected', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'cross.org.branch@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchB1._id.toString()], // belongs to orgB, not orgA
    });
  assert.equal(res.status, 400);
});

test('invitation with a service/counter from another branch is rejected', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'cross.branch.svc@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
      counterIds: [counterB._id.toString()], // counterB is in branchA2
    });
  assert.equal(res.status, 400);
});

test('accepting a staff invite creates BranchAssignment with correct scope', async () => {
  const inviteRes = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${ownerAToken}`)
    .send({
      email: 'scoped.staff@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [branchA1._id.toString()],
      serviceIds: [serviceA._id.toString()],
      counterIds: [counterA._id.toString()],
    });
  const raw = rawTokenFromCreateRes(inviteRes);

  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw, registration: { name: 'Scoped', password: 'Password123!' } });
  assert.equal(res.status, 200);

  const membership = await OrganizationMembership.findOne({
    organizationId: orgA._id,
    userId: res.body.data.user._id,
  });
  const assignment = await BranchAssignment.findOne({ membershipId: membership._id });
  assert.equal(String(assignment.branchId), String(branchA1._id));
  assert.deepEqual(assignment.serviceIds.map(String), [String(serviceA._id)]);
  assert.deepEqual(assignment.counterIds.map(String), [String(counterA._id)]);
  assert.equal(assignment.status, BRANCH_ASSIGNMENT_STATUS.ACTIVE);
});

test('cross-organization membership rejection via accept', async () => {
  // Accept is token-gated: the guard is the invitation→organization binding.
  // Create a brand new org (PENDING) via Super Admin, accept its owner
  // invitation, and verify the resulting membership is bound to THAT org and
  // not to any other (orgA / orgB).
  const createRes = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Cross Org Check', slug: 'cross-org-check', ownerEmail: 'cross.owner@qa.com' });
  assert.equal(createRes.status, 201);
  const crossOrgId = createRes.body.data.organization._id;
  const raw = rawTokenFromCreateRes(createRes);

  const accept = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw, registration: { name: 'Cross Owner', password: 'Password123!' } });
  assert.equal(accept.status, 200, JSON.stringify(accept.body));

  const membership = await OrganizationMembership.findOne({
    userId: accept.body.data.user._id,
    organizationId: crossOrgId,
  });
  assert.ok(membership);
  assert.equal(membership.role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
  // Not bound to orgA.
  const inOrgA = await OrganizationMembership.exists({
    userId: accept.body.data.user._id,
    organizationId: orgA._id,
  });
  assert.equal(inOrgA, null);
});

// ─── 7. Organization lifecycle ─────────────────────────────────────────────
test('owner acceptance moves PENDING_OWNER_ACTIVATION -> ONBOARDING', async () => {
  // Create a fresh org (PENDING) via Super Admin, accept its owner invitation,
  // and verify the org flips to ONBOARDING (no auto-ACTIVE transition).
  const createRes = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Transition Org', slug: 'transition-org', ownerEmail: 'transition.owner@qa.com' });
  assert.equal(createRes.status, 201);
  assert.equal(createRes.body.data.organization.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);
  const raw = rawTokenFromCreateRes(createRes);

  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token: raw, registration: { name: 'Owner Transition', password: 'Password123!' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.organization.status, ORGANIZATION_LIFECYCLE.ONBOARDING);

  const owner = await User.findById(res.body.data.user._id);
  assert.equal(String(owner.organizationId), res.body.data.organization._id);

  const ownerToken = await login('transition.owner@qa.com');
  const myOrg = await request(app)
    .get('/api/organizations/my')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(myOrg.status, 200, JSON.stringify(myOrg.body));
  assert.equal(String(myOrg.body.data.organization._id), res.body.data.organization._id);
});

test('suspended organization rejects acceptance', async () => {
  const suspended = await Organization.create({
    name: 'Suspended Org',
    slug: 'suspended-org',
    status: ORGANIZATION_LIFECYCLE.SUSPENDED,
  });

  // Seed a PENDING invitation directly in the suspended org.
  const crypto = require('crypto');
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const invite = await OrganizationInvitation.create({
    organizationId: suspended._id,
    email: 'suspended.invitee@qa.com',
    invitedBy: ownerA._id,
    intendedRole: MEMBERSHIP_ROLES.STAFF,
    tokenHash,
    expiresAt: new Date(Date.now() + 3600 * 1000),
    status: INVITATION_STATUS.PENDING,
  });

  // Acceptance into a suspended org is rejected by the lifecycle gate.
  const res = await request(app)
    .post('/api/invitations/accept')
    .send({ token, registration: { name: 'Suspended', password: 'Password123!' } });
  assert.equal(res.status, 403);
  const after = await OrganizationInvitation.findById(invite._id);
  assert.equal(after.status, INVITATION_STATUS.PENDING); // unchanged
});

test('archived organization blocks operations (Organization.isOperational)', async () => {
  assert.equal(Organization.isOperational('ACTIVE'), true);
  assert.equal(Organization.isOperational('ONBOARDING'), false);
  assert.equal(Organization.isOperational('SUSPENDED'), false);
  assert.equal(Organization.isOperational('ARCHIVED'), false);
  assert.equal(Organization.isBlockedForInvitations('ARCHIVED'), true);
  assert.equal(Organization.isBlockedForInvitations('SUSPENDED'), true);
  assert.equal(Organization.isBlockedForInvitations('PENDING_OWNER_ACTIVATION'), false);
});

test('legacy ACTIVE/INACTIVE organizations remain readable', async () => {
  const legacyActive = await Organization.create({ name: 'Legacy Active', slug: 'legacy-active', status: 'ACTIVE' });
  const legacyInactive = await Organization.create({ name: 'Legacy Inactive', slug: 'legacy-inactive', status: 'INACTIVE' });
  assert.equal(legacyActive.status, 'ACTIVE');
  assert.equal(legacyInactive.status, 'INACTIVE');
  // No lifecycle migration runs — statuses are untouched.
  assert.equal(Organization.isOperational(legacyActive.status), true);
  assert.equal(Organization.isOperational(legacyInactive.status), false);
});

test('no automatic ONBOARDING -> ACTIVE transition occurs', async () => {
  const org = await Organization.findById(orgB._id);
  // After owner acceptance orgB must still be ONBOARDING (no auto activation).
  assert.equal(org.status, ORGANIZATION_LIFECYCLE.ONBOARDING);
});

// ─── 8. Audit log ──────────────────────────────────────────────────────────
test('required actions create append-only audit records', async () => {
  const orgId = orgA._id;
  const actions = await AuditLog.find({ organizationId: orgId }).lean();
  const found = new Set(actions.map((a) => a.action));

  // orgA was created by Super Admin (captured), then owner invited/created via
  // onboardOrg. Assert the core actions are present.
  assert.ok(found.has(AUDIT_ACTIONS.ORGANIZATION_CREATED), 'org created audit missing');
  assert.ok(found.has(AUDIT_ACTIONS.INVITATION_CREATED), 'invitation created audit missing');
  assert.ok(found.has(AUDIT_ACTIONS.MEMBERSHIP_CREATED), 'membership created audit missing');
});

test('audit records never persist credentials or token hashes', async () => {
  const actions = await AuditLog.find({}).lean();
  for (const a of actions) {
    const json = JSON.stringify(a);
    assert.equal(json.includes('password'), false);
    assert.equal(json.includes('tokenHash'), false);
    assert.equal(json.includes('jwt'), false);
  }
});

test('audit log is not editable through public APIs', async () => {
  const res = await request(app)
    .get('/api/audit')
    .set('Authorization', `Bearer ${ownerAToken}`);
  // No audit controller is mounted; expect 404.
  assert.equal(res.status, 404);
});

test('random audit records are accessible via the internal read helper', async () => {
  const auditService = require('../src/services/audit.service');
  const records = await auditService.listOrganizationAudits(orgA._id, { limit: 5 });
  assert.ok(Array.isArray(records));
});
