/**
 * Phase 2.2 — centralized membership-based authorization tests.
 *
 * Runs with MEMBERSHIP_AUTH_MODE=ENFORCED so that membership & branch/scope
 * enforcement is authoritative (the mode that will be used after backfill).
 * This file drives the REAL protected HTTP routes (org management, hierarchy,
 * staff, queue operations) and the socket room-scope resolver.
 *
 * NOTE: socket.io-client is not installed, so the Socket.IO authorization path
 * is exercised by calling the actual `canJoinRoom` helper (the single source of
 * truth for room authorization) with realistic socket contexts.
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
const { QueueEntry } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { canJoinRoom } = require('../src/services/socketScope.service');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  MANAGER_SCOPE,
  ROLES,
} = require('../src/constants');

let mongoServer;

// ── Fixtures ──────────────────────────────────────────────────────────────
let orgA;
let orgB;
let branchA;
let branchB;
let deptA;
let serviceA;
let counterA;
let counterB;

let owner;      // legacy ORG_ADMIN + OWNER membership in orgA
let ownerToken;
let managerWide; // ORG_WIDE manager in orgA
let managerStdideToken;
let managerBranch; // SELECTED_BRANCHES manager -> branchA only
let managerBranchToken;
let branchManager; // BRANCH_MANAGER -> branchB
let branchManagerToken;
let staff;       // STAFF -> branchA, counterA, serviceA
let staffToken;
let customer;    // USER account, no membership
let customerToken;
let superAdmin;
let superToken;

const login = async (email) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.data?.token || res.body.token;
};

const makeUser = async ({ name, email, role, organizationId = null }) => {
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

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  await User.init();
  await OrganizationMembership.init();
  await BranchAssignment.init();

  orgA = await Organization.create({ name: 'Org A Hospital', slug: 'org-a', industryType: 'HEALTHCARE' });
  orgB = await Organization.create({ name: 'Org B Clinic', slug: 'org-b', industryType: 'HEALTHCARE' });

  branchA = await Branch.create({ organizationId: orgA._id, name: 'Branch A', code: 'BA' });
  branchB = await Branch.create({ organizationId: orgA._id, name: 'Branch B', code: 'BB' });

  deptA = await Department.create({ organizationId: orgA._id, branchId: branchA._id, name: 'Consultation', code: 'CONS' });
  serviceA = await Service.create({
    organizationId: orgA._id,
    branchId: branchA._id,
    departmentId: deptA._id,
    name: 'General Consultation',
    prefix: 'GEN',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
  });
  counterA = await Counter.create({
    organizationId: orgA._id,
    branchId: branchA._id,
    departmentId: deptA._id,
    counterNumber: 'C1',
    supportedServiceIds: [serviceA._id],
  });
  counterB = await Counter.create({
    organizationId: orgA._id,
    branchId: branchB._id,
    departmentId: deptA._id,
    counterNumber: 'C2',
    supportedServiceIds: [serviceA._id],
  });

  // ── Users ─────────────────────────────────────────────────────────────
  owner = await makeUser({ name: 'Owner', email: 'owner@qa.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });
  ownerToken = await login('owner@qa.com');
  await OrganizationMembership.create({
    userId: owner._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });

  managerWide = await makeUser({ name: 'Manager Wide', email: 'managerwide@qa.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });
  managerWideToken = await login('managerwide@qa.com');
  await OrganizationMembership.create({
    userId: managerWide._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE, managerScope: MANAGER_SCOPE.ORG_WIDE,
  });

  managerBranch = await makeUser({ name: 'Manager Branch', email: 'managerbranch@qa.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });
  managerBranchToken = await login('managerbranch@qa.com');
  const mgrMembership = await OrganizationMembership.create({
    userId: managerBranch._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE, managerScope: MANAGER_SCOPE.SELECTED_BRANCHES, branchIds: [branchA._id],
  });

  branchManager = await makeUser({ name: 'Branch Manager', email: 'branchmgr@qa.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });
  branchManagerToken = await login('branchmgr@qa.com');
  const bmMembership = await OrganizationMembership.create({
    userId: branchManager._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.BRANCH_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE, branchIds: [branchB._id],
  });
  await BranchAssignment.create({
    membershipId: bmMembership._id, organizationId: orgA._id, branchId: branchB._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: owner._id,
  });

  staff = await makeUser({ name: 'Staff', email: 'staff@qa.com', role: ROLES.STAFF, organizationId: orgA._id });
  staffToken = await login('staff@qa.com');
  const staffMembership = await OrganizationMembership.create({
    userId: staff._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMembership._id, organizationId: orgA._id, branchId: branchA._id,
    serviceIds: [serviceA._id], counterIds: [counterA._id],
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: owner._id,
  });

  customer = await makeUser({ name: 'Customer', email: 'customer@qa.com', role: ROLES.CUSTOMER });
  customerToken = await login('customer@qa.com');

  superAdmin = await makeUser({ name: 'Super Admin', email: 'super@qa.com', role: ROLES.SUPER_ADMIN });
  superToken = await login('super@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ─── 1. Workspace / membership endpoints ──────────────────────────────────
test('GET /api/me/memberships lists only own memberships, never hashes', async () => {
  const res = await request(app).get('/api/me/memberships').set('Authorization', `Bearer ${staffToken}`);
  assert.equal(res.status, 200);
  const list = res.body.data.memberships;
  assert.ok(Array.isArray(list));
  assert.equal(list.length, 1);
  assert.equal(String(list[0].organizationId), String(orgA._id));
  assert.equal(list[0].role, MEMBERSHIP_ROLES.STAFF);
  // No invitation/token hash fields are exposed.
  assert.equal('tokenHash' in list[0], false);
  assert.equal('permissions' in list[0], false);
});

test('POST /api/me/workspace rejects another user membership membership', async () => {
  const foreignMembership = await OrganizationMembership.create({
    userId: customer._id, organizationId: orgB._id, role: MEMBERSHIP_ROLES.BRANCH_MANAGER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  const res = await request(app)
    .post('/api/me/workspace')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ membershipId: foreignMembership._id.toString() });
  assert.equal(res.status, 403);
});

test('POST /api/me/workspace rejects inactive membership', async () => {
  // Use orgA (customer has no membership there yet) to avoid the unique
  // (userId, organizationId) constraint already used by the prior test.
  const inactiveMembership = await OrganizationMembership.create({
    userId: customer._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.INACTIVE,
  });
  const res = await request(app)
    .post('/api/me/workspace')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ membershipId: inactiveMembership._id.toString() });
  assert.equal(res.status, 403);
});

test('POST /api/me/workspace selects own active membership', async () => {
  const res = await request(app)
    .post('/api/me/workspace')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ membershipId: (await OrganizationMembership.findOne({ userId: staff._id }).lean())._id.toString() });
  assert.equal(res.status, 200);
  assert.ok(res.body.data.workspaceToken);
});

// ─── 2. Cross-organization / cross-branch rejection ───────────────────────
test('OWNER can update own organization', async () => {
  const res = await request(app)
    .put(`/api/organizations/${orgA._id}`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Org A Renamed', industryType: 'HEALTHCARE' });
  assert.equal(res.status, 200);
});

test('OWNER can create a department using membership organization context', async () => {
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ branchId: branchA._id, name: 'Owner Department', code: 'OWN', description: '' });

  assert.equal(res.status, 201);
  assert.equal(String(res.body.data.organizationId), String(orgA._id));
  assert.equal(String(res.body.data.branchId), String(branchA._id));
  const persisted = await Department.findById(res.body.data._id);
  assert.ok(persisted);
  assert.equal(String(persisted.organizationId), String(orgA._id));
});

test('OWNER cannot create a department in a branch from another organization', async () => {
  const foreignBranch = await Branch.create({ organizationId: orgB._id, name: 'Foreign Branch', code: 'FB' });
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ branchId: foreignBranch._id, name: 'Foreign Department', code: 'FDEPT' });

  assert.equal(res.status, 404);
  assert.equal(res.body.message, 'Branch not found in your organization');
});

test('department branch choices are limited to the active membership branch scope', async () => {
  const ownerBranches = await request(app)
    .get('/api/hierarchy/branches')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(ownerBranches.status, 200);
  assert.deepEqual(
    ownerBranches.body.data.map((item) => String(item._id)).sort(),
    [String(branchA._id), String(branchB._id)].sort()
  );

  const managerBranches = await request(app)
    .get('/api/hierarchy/branches')
    .set('Authorization', `Bearer ${managerBranchToken}`);
  assert.equal(managerBranches.status, 200);
  assert.deepEqual(managerBranches.body.data.map((item) => String(item._id)), [String(branchA._id)]);
});

test('user without department permission cannot create a department', async () => {
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ branchId: branchA._id, name: 'Unauthorized Department', code: 'NOPE' });

  assert.equal(res.status, 403);
});

test('OWNER cannot target another organization through department payload', async () => {
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ organizationId: orgB._id, branchId: branchA._id, name: 'Forged Department', code: 'FORGE' });

  assert.equal(res.status, 403);
  assert.equal(await Department.countDocuments({ name: 'Forged Department' }), 0);
});

test('OWNER cannot update another organization', async () => {
  const res = await request(app)
    .put(`/api/organizations/${orgB._id}`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Should Not Work' });
  assert.equal(res.status, 403);
});

// ─── 3. Branch scope for managers / branch managers ───────────────────────
test('ORG_WIDE manager can create a branch in orgA', async () => {
  const res = await request(app)
    .post(`/api/organizations/${orgA._id}/branches`)
    .set('Authorization', `Bearer ${managerWideToken}`)
    .send({ name: 'Branch Wide', code: 'BW', industryType: 'HEALTHCARE' });
  assert.equal(res.status, 201);
});

test('SELECTED_BRANCHES manager cannot create a counter in an unassigned branch', async () => {
  // createBranch under the org is an org-level op; branch scope is enforced on
  // branch-scoped operations (e.g. queue). The manager must not be able to
  // target branchB directly. We verify via counter ops below instead.
  const res = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${managerBranchToken}`)
    .send({
      organizationId: orgA._id.toString(),
      branchId: branchB._id.toString(),
      departmentId: deptA._id.toString(),
      counterNumber: 'CB',
      supportedServiceIds: [serviceA._id.toString()],
    });
  // counterB is NOT in the manager's selected branch list -> 403 in ENFORCED.
  assert.equal(res.status, 403);
});

test('BRANCH_MANAGER cannot operate a counter in unassigned branch', async () => {
  const res = await request(app)
    .patch(`/api/hierarchy/counters/${counterA._id}/status`)
    .set('Authorization', `Bearer ${branchManagerToken}`)
    .send({ status: 'PAUSED' });
  assert.equal(res.status, 403);
});

test('BRANCH_MANAGER can operate a counter in assigned branch', async () => {
  const res = await request(app)
    .patch(`/api/hierarchy/counters/${counterB._id}/status`)
    .set('Authorization', `Bearer ${branchManagerToken}`)
    .send({ status: 'PAUSED' });
  assert.equal(res.status, 200);
});

// ─── 4. Staff queue scope ─────────────────────────────────────────────────
test('STAFF can call next on assigned counter', async () => {
  // A customer joins the queue for serviceA (branchA).
  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: serviceA._id.toString(), customerName: 'Patient One', customerPhone: '9111111111' });
  assert.equal(join.status, 201);

  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterA._id.toString() });
  assert.equal(res.status, 200);
  assert.ok(res.body.data.entry);
});

test('STAFF cannot call next on an unassigned counter (cross-branch)', async () => {
  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: serviceA._id.toString(), customerName: 'Patient Two', customerPhone: '9222222222' });
  assert.equal(join.status, 201);

  // counterB is in branchB, which staff is not assigned to.
  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterB._id.toString() });
  assert.equal(res.status, 403);
});

test('STAFF cannot execute an invalid queue transition', async () => {
  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: serviceA._id.toString(), customerName: 'Patient Three', customerPhone: '9333333333' });
  assert.equal(join.status, 201);
  const entryId = join.body.data.entry._id;

  // A terminal state is not valid from WAITING.
  const res = await request(app)
    .patch(`/api/queues/entries/${entryId}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: 'COMPLETED' });
  assert.equal(res.status, 400);
});

// ─── 5. Staff assignment validity ─────────────────────────────────────────
test('STAFF with an INACTIVE assignment cannot operate the counter', async () => {
  const inactiveStaff = await makeUser({ name: 'Inactive Staff', email: 'inactive.staff@qa.com', role: ROLES.STAFF, organizationId: orgA._id });
  const inactiveStaffToken = await login('inactive.staff@qa.com');
  const mem = await OrganizationMembership.create({
    userId: inactiveStaff._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: mem._id, organizationId: orgA._id, branchId: branchA._id,
    serviceIds: [serviceA._id], counterIds: [counterA._id],
    status: BRANCH_ASSIGNMENT_STATUS.INACTIVE, assignedBy: owner._id,
  });

  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: serviceA._id.toString(), customerName: 'Patient Four', customerPhone: '9444444444' });
  assert.equal(join.status, 201);

  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${inactiveStaffToken}`)
    .send({ counterId: counterA._id.toString() });
  assert.equal(res.status, 403);
});

test('STAFF with an EXPIRED assignment cannot operate the counter', async () => {
  const expiredStaff = await makeUser({ name: 'Expired Staff', email: 'expired.staff@qa.com', role: ROLES.STAFF, organizationId: orgA._id });
  const expiredStaffToken = await login('expired.staff@qa.com');
  const mem = await OrganizationMembership.create({
    userId: expiredStaff._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: mem._id, organizationId: orgA._id, branchId: branchA._id,
    serviceIds: [serviceA._id], counterIds: [counterA._id],
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    validFrom: new Date(Date.now() - 10 * 24 * 3600 * 1000),
    validUntil: new Date(Date.now() - 5 * 24 * 3600 * 1000),
    assignedBy: owner._id,
  });

  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: serviceA._id.toString(), customerName: 'Patient Five', customerPhone: '9555555555' });
  assert.equal(join.status, 201);

  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${expiredStaffToken}`)
    .send({ counterId: counterA._id.toString() });
  assert.equal(res.status, 403);
});

// ─── 6. Missing / inactive membership fails closed (ENFORCED) ──────────────
test('user with NO membership cannot operate staff queue routes', async () => {
  // customer has no membership; call-next requires STAFF (membership) scope.
  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ counterId: counterA._id.toString() });
  assert.equal(res.status, 403);
});

test('inactive membership fails closed even with legacy STAFF role', async () => {
  const dormantStaff = await makeUser({ name: 'Dormant Staff', email: 'dormant.staff@qa.com', role: ROLES.STAFF, organizationId: orgA._id });
  const dormantStaffToken = await login('dormant.staff@qa.com');
  await OrganizationMembership.create({
    userId: dormantStaff._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.INACTIVE,
  });

  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${dormantStaffToken}`)
    .send({ counterId: counterA._id.toString() });
  assert.equal(res.status, 403);
});

// ─── 7. Customer route compatibility ──────────────────────────────────────
test('CUSTOMER can track their own ticket', async () => {
  const join = await request(app)
    .post('/api/queues/join')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ serviceId: serviceA._id.toString(), customerName: 'Customer Track', customerPhone: '9666666666' });
  assert.equal(join.status, 201);
  const entryId = join.body.data.entry._id;

  const res = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(res.status, 200);
});

// ─── 8. Super Admin platform access ───────────────────────────────────────
test('SUPER_ADMIN can access platform stats', async () => {
  const res = await request(app)
    .get('/api/auth/platform/stats')
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
});

test('SUPER_ADMIN is not blocked by org scope on platform route', async () => {
  const res = await request(app)
    .get('/api/auth/platform/stats')
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
});

// ─── 9. Socket.IO room authorization (via canJoinRoom) ────────────────────
function fakeSocket({ userId, userRole = 'CUSTOMER', organizationId = null, isPlatformAdmin = false }) {
  return { userId, userRole, organizationId, isPlatformAdmin };
}

test('public service room allows anonymous viewer', async () => {
  const socket = fakeSocket({ userId: null, userRole: null });
  const allowed = await canJoinRoom(socket, `service:${serviceA._id}`);
  assert.equal(allowed, true);
});

test('public service room rejects malformed/unknown room', async () => {
  const socket = fakeSocket({ userId: null });
  assert.equal(await canJoinRoom(socket, 'service:'), false);
  assert.equal(await canJoinRoom(socket, 'bogus:xxx'), false);
  assert.equal(await canJoinRoom(socket, 'notaroom'), false);
});

test('user room is restricted to the owner', async () => {
  const socket = fakeSocket({ userId: 'u1' });
  assert.equal(await canJoinRoom(socket, 'user:u1'), true);
  assert.equal(await canJoinRoom(socket, 'user:u2'), false);
});

test('org room allowed for owner membership; denied cross-tenant', async () => {
  const ownerSocket = fakeSocket({ userId: owner._id.toString(), userRole: ROLES.ORGANIZATION_ADMIN });
  assert.equal(await canJoinRoom(ownerSocket, `org:${orgA._id}`), true);
  assert.equal(await canJoinRoom(ownerSocket, `org:${orgB._id}`), false);
});

test('branch room allowed only within membership org', async () => {
  const ownerSocket = fakeSocket({ userId: owner._id.toString(), userRole: ROLES.ORGANIZATION_ADMIN });
  assert.equal(await canJoinRoom(ownerSocket, `branch:${branchA._id}`), true);
  // branchB belongs to orgA too, so owner may join.
  assert.equal(await canJoinRoom(ownerSocket, `branch:${branchB._id}`), true);
});

test('staff counter room allowed in assigned branch; denied unassigned', async () => {
  const staffSocket = fakeSocket({ userId: staff._id.toString(), userRole: ROLES.STAFF });
  assert.equal(await canJoinRoom(staffSocket, `counter:${counterA._id}`), true);
  assert.equal(await canJoinRoom(staffSocket, `counter:${counterB._id}`), false);
});

test('ticket room allowed for owning customer', async () => {
  // Fresh customer: the shared `customer` still holds an active token from the
  // tracking test, and the one-active-token rule would reject a second join.
  const ticketCustomer = await makeUser({ name: 'Ticket Customer', email: 'ticket.cust@qa.com', role: ROLES.CUSTOMER });
  const ticketCustToken = await login('ticket.cust@qa.com');

  const join = await request(app)
    .post('/api/queues/join')
    .set('Authorization', `Bearer ${ticketCustToken}`)
    .send({ serviceId: serviceA._id.toString(), customerName: 'Ticket Owner', customerPhone: '9777777777' });
  assert.equal(join.status, 201);
  const entryId = join.body.data.entry._id;

  const customerSocket = fakeSocket({ userId: ticketCustomer._id.toString(), userRole: ROLES.CUSTOMER });
  assert.equal(await canJoinRoom(customerSocket, `ticket:${entryId}`), true);

  const otherSocket = fakeSocket({ userId: 'someoneelse', userRole: ROLES.CUSTOMER });
  assert.equal(await canJoinRoom(otherSocket, `ticket:${entryId}`), false);
});
