/**
 * BUG-01 / BUG-12 regression tests — ENFORCED membership mode.
 *
 * Proves that even with the authoritative membership guard, resource-level
 * authorization still prevents cross-tenant, cross-branch, and scopeless
 * queue-ticket mutations.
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
const Queue = require('../src/models/Queue');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

const today = new Date().toISOString().split('T')[0];

let mongoServer;
let orgA;
let orgB;
let branchA1;
let branchA2;
let branchB;
let serviceA1;
let serviceB;
let queueA1;
let queueA2;
let queueB;
let ownerA;
let ownerToken;
let staffA;
let staffToken;
let scopelessA;
let scopelessToken;
let customerToken;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

const makeUser = (overrides) =>
  User.create({ name: 'User', password: 'Password123!', ...overrides });

const makeEntry = ({ queue, org, branch, service, token, status = QUEUE_ENTRY_STATUS.WAITING }) =>
  QueueEntry.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    queueId: queue._id,
    customerName: 'Queue Test Customer',
    customerPhone: '9000000000',
    tokenNumber: token,
    sequenceNumber: 1,
    date: today,
    status,
  });

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  await User.init();
  await OrganizationMembership.init();
  await BranchAssignment.init();

  orgA = await Organization.create({ name: 'Tenant A', slug: 'enforced-a', industryType: 'RETAIL' });
  orgB = await Organization.create({ name: 'Tenant B', slug: 'enforced-b', industryType: 'RETAIL' });

  branchA1 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 1', code: 'EA1' });
  branchA2 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 2', code: 'EA2' });
  branchB = await Branch.create({ organizationId: orgB._id, name: 'B Branch', code: 'EB1' });

  const deptA1 = await Department.create({ organizationId: orgA._id, branchId: branchA1._id, name: 'A Dept 1', code: 'EAD1' });
  const deptA2 = await Department.create({ organizationId: orgA._id, branchId: branchA2._id, name: 'A Dept 2', code: 'EAD2' });
  const deptB = await Department.create({ organizationId: orgB._id, branchId: branchB._id, name: 'B Dept', code: 'EBD1' });

  serviceA1 = await Service.create({
    organizationId: orgA._id, branchId: branchA1._id, departmentId: deptA1._id,
    name: 'A Service 1', prefix: 'EA1',
  });
  const serviceA2 = await Service.create({
    organizationId: orgA._id, branchId: branchA2._id, departmentId: deptA2._id,
    name: 'A Service 2', prefix: 'EA2',
  });
  serviceB = await Service.create({
    organizationId: orgB._id, branchId: branchB._id, departmentId: deptB._id,
    name: 'B Service', prefix: 'EB1',
  });

  queueA1 = await Queue.create({ organizationId: orgA._id, branchId: branchA1._id, serviceId: serviceA1._id, date: today });
  queueA2 = await Queue.create({ organizationId: orgA._id, branchId: branchA2._id, serviceId: serviceA2._id, date: today });
  queueB = await Queue.create({ organizationId: orgB._id, branchId: branchB._id, serviceId: serviceB._id, date: today });

  ownerA = await makeUser({
    name: 'Owner A', email: 'enforced.owner@qa.com',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id,
  });
  await OrganizationMembership.create({
    userId: ownerA._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  ownerToken = await login('enforced.owner@qa.com');

  staffA = await makeUser({
    name: 'Staff A', email: 'enforced.staff@qa.com',
    role: ROLES.STAFF, organizationId: orgA._id,
  });
  const staffMembership = await OrganizationMembership.create({
    userId: staffA._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMembership._id, organizationId: orgA._id, branchId: branchA1._id,
    serviceIds: [serviceA1._id], status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: ownerA._id,
  });
  staffToken = await login('enforced.staff@qa.com');

  scopelessA = await makeUser({
    name: 'Scopeless Staff', email: 'enforced.scopeless@qa.com',
    role: ROLES.STAFF, organizationId: orgA._id,
  });
  await OrganizationMembership.create({
    userId: scopelessA._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  scopelessToken = await login('enforced.scopeless@qa.com');

  const customer = await makeUser({
    name: 'Customer', email: 'enforced.customer@qa.com', role: ROLES.CUSTOMER,
  });
  customerToken = await login('enforced.customer@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('ENFORCED: org-wide OWNER can mutate an own-org ticket', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'E-OWNER-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, QUEUE_ENTRY_STATUS.CANCELLED);
});

test('ENFORCED: branch-scoped STAFF can mutate a ticket in their assigned branch', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'E-STAFF-OK-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, QUEUE_ENTRY_STATUS.CANCELLED);
});

test('ENFORCED: branch-scoped STAFF cannot mutate a ticket in an unassigned branch', async () => {
  const entry = await makeEntry({
    queue: queueA2, org: orgA, branch: branchA2, service: serviceA1, token: 'E-STAFF-BRANCH-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('ENFORCED: scopeless STAFF membership cannot mutate an own-org ticket', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'E-SCOPELESS-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${scopelessToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('ENFORCED: membership of another tenant cannot mutate a foreign ticket', async () => {
  const entry = await makeEntry({
    queue: queueB, org: orgB, branch: branchB, service: serviceB, token: 'E-CROSS-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('ENFORCED: CUSTOMER without membership is rejected by the staff route', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'E-CUSTOMER-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
});
