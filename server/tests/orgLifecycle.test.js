/**
 * Phase 2.7 — Organization lifecycle enforcement (Task 3).
 *
 * Verifies the REAL HTTP endpoints under ENFORCED membership auth:
 *   - ACTIVE organization: permitted org-scoped operations work.
 *   - SUSPENDED organization: protected organizational operations are denied.
 *   - ARCHIVED organization: protected organizational operations are denied.
 *   - Inactive membership: denied.
 *   - Revoked membership: denied.
 *   - Public endpoints intended to remain accessible still behave correctly.
 *
 * Uses an isolated MongoMemoryServer; never touches a protected database.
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
const OrganizationMembership = require('../src/models/OrganizationMembership');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, ORGANIZATION_LIFECYCLE } = require('../src/constants');

let mongoServer;

const makeUser = async ({ name, email, role = ROLES.CUSTOMER }) =>
  User.create({ name, email, password: 'Password123!', phone: '9000000000', role });

const login = async (email) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body?.data?.token || res.body?.token;
};

let superToken;
let ownerToken;
let orgId;
let ownerMembershipId;
let branchId;

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await User.init();
  await Organization.init();
  await Branch.init();
  await OrganizationMembership.init();

  await makeUser({ name: 'Super Admin', email: 'lc-super@qa.com', role: ROLES.SUPER_ADMIN });
  superToken = await login('lc-super@qa.com');

  // Owner carries the legacy ORG_ADMIN role (realistic rollout pairing) plus an
  // active OWNER membership, so both membershipGuard and the legacy authorize
  // gate pass for ACTIVE organizations — isolating the lifecycle/membership gate.
  await makeUser({ name: 'Owner', email: 'lc-owner@qa.com', role: ROLES.ORGANIZATION_ADMIN });
  const org = await Organization.create({
    name: 'Lifecycle Co',
    slug: 'lifecycle-co',
    industryType: 'HEALTHCARE',
    status: ORGANIZATION_LIFECYCLE.ACTIVE,
  });
  orgId = org._id;

  const owner = await User.findOne({ email: 'lc-owner@qa.com' });
  const mem = await OrganizationMembership.create({
    userId: owner._id,
    organizationId: orgId,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
    activatedAt: new Date(),
  });
  ownerMembershipId = mem._id;
  assert.ok(ownerMembershipId);

  const branch = await Branch.create({ organizationId: orgId, name: 'Main', code: 'MAIN' });
  branchId = branch._id;

  // Put the org in ACTIVE for the positive case.
  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ACTIVE });

  ownerToken = await login('lc-owner@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// The protected org operation used throughout: create a branch. This route
// goes through membershipGuard(PERMISSIONS.ORG_MANAGE_BRANCHES) + authorize +
// tenantGuard, so it is the correct target for lifecycle/membership gates.
const createProtectedBranch = (token) =>
  request(app)
    .post(`/api/organizations/${orgId}/branches`)
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'New Branch', code: 'NEW' });

// ── ACTIVE organization: permitted operations work ────────────────────────

test('ACTIVE organization: owner can create a branch (protected op succeeds)', async () => {
  const res = await createProtectedBranch(ownerToken);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  await Branch.deleteMany({ code: 'NEW' });
});

// ── SUSPENDED organization: protected operations denied ──────────────────

test('SUSPENDED organization: protected organizational operations are denied', async () => {
  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.SUSPENDED });

  const res = await createProtectedBranch(ownerToken);
  assert.equal(res.status, 403, `expected 403 for suspended org (got ${res.status})`);
  assert.match(res.body.message, /not active/i);

  // Restore for subsequent tests.
  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ACTIVE });
});

// ── ARCHIVED organization: protected operations denied ───────────────────

test('ARCHIVED organization: protected organizational operations are denied', async () => {
  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ARCHIVED });

  const res = await createProtectedBranch(ownerToken);
  assert.equal(res.status, 403, `expected 403 for archived org (got ${res.status})`);
  assert.match(res.body.message, /not active/i);

  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ACTIVE });
});

// ── Inactive / revoked membership ────────────────────────────────────────

test('inactive membership: protected org operation is denied', async () => {
  await OrganizationMembership.findByIdAndUpdate(ownerMembershipId, { status: MEMBERSHIP_STATUS.INACTIVE });

  const res = await createProtectedBranch(ownerToken);
  assert.equal(res.status, 403, `expected 403 for inactive membership (got ${res.status})`);

  await OrganizationMembership.findByIdAndUpdate(ownerMembershipId, { status: MEMBERSHIP_STATUS.ACTIVE });
});

test('revoked membership: protected org operation is denied', async () => {
  // Note: the OrganizationMembership lifecycle is PENDING -> ACTIVE -> INACTIVE
  // (no distinct REVOKED status). Revocation is realized as INACTIVE; the
  // membership is re-validated on every request, so a deactivated/revoked
  // membership must fail closed.
  await OrganizationMembership.findByIdAndUpdate(ownerMembershipId, { status: MEMBERSHIP_STATUS.INACTIVE });

  const res = await createProtectedBranch(ownerToken);
  assert.equal(res.status, 403, `expected 403 for revoked membership (got ${res.status})`);

  await OrganizationMembership.findByIdAndUpdate(ownerMembershipId, { status: MEMBERSHIP_STATUS.ACTIVE });
});

// ── Public endpoints remain accessible ───────────────────────────────────

test('public endpoints remain accessible while org is suspended', async () => {
  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.SUSPENDED });

  // Public, unauthenticated org branch listing must remain accessible even
  // when the org is suspended (public directory behavior).
  const publicBranches = await request(app).get(`/api/organizations/${orgId}/branches`);
  assert.equal(publicBranches.status, 200);

  // Public health route remains accessible.
  const health = await request(app).get('/api/health');
  assert.equal(health.status, 200);

  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ACTIVE });
});
