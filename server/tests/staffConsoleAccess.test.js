/**
 * BUG-07 regression tests (LEGACY mode) — staff created through the product
 * must be able to enter the staff console.
 *
 * Replays the real admin journey: POST /api/staff -> login as the new staff
 * member -> memberships list (what the client workspace resolver consumes)
 * -> queue operations (call-next / status) within the assigned branch.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'LEGACY';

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
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let orgA;
let orgB;
let orgNoBranch;
let branchA;
let branchB;
let adminToken;
let serviceA;
let counterA;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), OrganizationMembership.init(), BranchAssignment.init()]);

  orgA = await Organization.create({ name: 'Staff Org A', slug: 'staff-org-a', industryType: 'RETAIL' });
  orgB = await Organization.create({ name: 'Staff Org B', slug: 'staff-org-b', industryType: 'RETAIL' });
  orgNoBranch = await Organization.create({ name: 'No Branch Org', slug: 'no-branch-org', industryType: 'RETAIL' });

  branchA = await Branch.create({ organizationId: orgA._id, name: 'A Main', code: 'AMAIN' });
  branchB = await Branch.create({ organizationId: orgB._id, name: 'B Main', code: 'BMAIN' });

  const deptA = await Department.create({ organizationId: orgA._id, branchId: branchA._id, name: 'Desk', code: 'DESK' });
  serviceA = await Service.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
    name: 'Counter Service', prefix: 'GEN',
  });
  counterA = await Counter.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
    counterNumber: 'C1', supportedServiceIds: [serviceA._id],
  });

  await User.create({
    name: 'Org Admin A', email: 'staff.admin.a@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id,
  });
  adminToken = await login('staff.admin.a@qa.com');

  await User.create({
    name: 'Org Admin NoBranch', email: 'staff.admin.nb@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgNoBranch._id,
  });
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-07: admin-created staff gets ACTIVE membership + branch assignment', async () => {
  const res = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'New Operator', email: 'operator.one@qa.com', password: 'OperatorPass1!',
      phone: '9000000001', assignedBranchId: String(branchA._id),
    });

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.role, 'STAFF');
  assert.equal(String(res.body.data.organizationId), String(orgA._id));
  assert.equal(String(res.body.data.assignedBranchId), String(branchA._id));

  const membership = await OrganizationMembership.findOne({ userId: res.body.data._id, organizationId: orgA._id });
  assert.ok(membership, 'membership must be created with the account');
  assert.equal(membership.role, MEMBERSHIP_ROLES.STAFF);
  assert.equal(membership.status, MEMBERSHIP_STATUS.ACTIVE);
  assert.deepEqual(membership.branchIds.map(String), [String(branchA._id)]);

  const assignment = await BranchAssignment.findOne({ membershipId: membership._id, branchId: branchA._id });
  assert.ok(assignment, 'branch assignment must be created with the account');
  assert.equal(assignment.status, BRANCH_ASSIGNMENT_STATUS.ACTIVE);
});

test('BUG-07: admin-created staff can log in, resolve staff workspace, and operate the queue', async () => {
  const staffToken = await login('operator.one@qa.com', 'OperatorPass1!');

  // This is exactly what the client workspace resolver consumes: an ACTIVE
  // STAFF membership maps to the /staff/dashboard workspace kind.
  const membershipsRes = await request(app)
    .get('/api/me/memberships')
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(membershipsRes.status, 200, JSON.stringify(membershipsRes.body));
  const staffMemberships = membershipsRes.body.data.memberships.filter((m) => m.role === 'STAFF' && m.status === 'ACTIVE');
  assert.equal(staffMemberships.length, 1);

  // End-to-end queue journey in the assigned branch.
  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(serviceA._id), customerName: 'Walk In', customerPhone: '9111111111' });
  assert.equal(join.status, 201, JSON.stringify(join.body));
  const entryId = join.body.data.entry._id;

  const callNext = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: String(counterA._id) });
  assert.equal(callNext.status, 200, JSON.stringify(callNext.body));
  assert.equal(callNext.body.data.entry.status, 'CALLED');

  const startService = await request(app)
    .patch(`/api/queues/entries/${entryId}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: 'IN_SERVICE' });
  assert.equal(startService.status, 200, JSON.stringify(startService.body));
});

test('BUG-07: staff creation without a branch defaults to the org active branch', async () => {
  const res = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Default Branch Op', email: 'operator.two@qa.com', password: 'OperatorPass1!' });

  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(String(res.body.data.assignedBranchId), String(branchA._id));
});

test('BUG-07: staff creation cannot assign a branch from another organization', async () => {
  const res = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Cross Tenant Op', email: 'operator.cross@qa.com', password: 'OperatorPass1!',
      assignedBranchId: String(branchB._id),
    });

  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(await User.findOne({ email: 'operator.cross@qa.com' }), null);
});

test('BUG-07: staff creation in an org with no active branch is rejected', async () => {
  const nbToken = await login('staff.admin.nb@qa.com');
  const res = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${nbToken}`)
    .send({ name: 'No Branch Op', email: 'operator.nb@qa.com', password: 'OperatorPass1!' });

  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(await User.findOne({ email: 'operator.nb@qa.com' }), null);
});

test('BUG-07: duplicate staff email is rejected with 409', async () => {
  const res = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Dup Op', email: 'operator.one@qa.com', password: 'OperatorPass1!' });

  assert.equal(res.status, 409, JSON.stringify(res.body));
});
