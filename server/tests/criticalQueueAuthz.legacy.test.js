/**
 * BUG-01 / BUG-12 regression tests — LEGACY membership mode.
 *
 * These tests reproduce the cross-tenant queue-ticket manipulation exploit and
 * the scopeless-membership fail-open. They run with the default LEGACY
 * authorization mode to prove the fix does not depend on ENFORCED rollout.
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
const Queue = require('../src/models/Queue');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../src/models/QueueEntry');
const { ROLES } = require('../src/constants');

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
let counterForeign;
let counterOtherBranch;
let staffA;
let staffToken;
let staffNoOrg;
let staffNoOrgToken;
let customer;
let customerToken;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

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

  orgA = await Organization.create({ name: 'Tenant A', slug: 'tenant-a', industryType: 'RETAIL' });
  orgB = await Organization.create({ name: 'Tenant B', slug: 'tenant-b', industryType: 'RETAIL' });

  branchA1 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 1', code: 'A1' });
  branchA2 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 2', code: 'A2' });
  branchB = await Branch.create({ organizationId: orgB._id, name: 'B Branch', code: 'B1' });

  const deptA1 = await Department.create({ organizationId: orgA._id, branchId: branchA1._id, name: 'A Dept 1', code: 'AD1' });
  const deptA2 = await Department.create({ organizationId: orgA._id, branchId: branchA2._id, name: 'A Dept 2', code: 'AD2' });
  const deptB = await Department.create({ organizationId: orgB._id, branchId: branchB._id, name: 'B Dept', code: 'BD1' });

  serviceA1 = await Service.create({
    organizationId: orgA._id, branchId: branchA1._id, departmentId: deptA1._id,
    name: 'A Service 1', prefix: 'A1',
  });
  const serviceA2 = await Service.create({
    organizationId: orgA._id, branchId: branchA2._id, departmentId: deptA2._id,
    name: 'A Service 2', prefix: 'A2',
  });
  serviceB = await Service.create({
    organizationId: orgB._id, branchId: branchB._id, departmentId: deptB._id,
    name: 'B Service', prefix: 'B1',
  });

  queueA1 = await Queue.create({ organizationId: orgA._id, branchId: branchA1._id, serviceId: serviceA1._id, date: today });
  queueA2 = await Queue.create({ organizationId: orgA._id, branchId: branchA2._id, serviceId: serviceA2._id, date: today });
  queueB = await Queue.create({ organizationId: orgB._id, branchId: branchB._id, serviceId: serviceB._id, date: today });

  // A counter in tenant A that (maliciously / by misconfiguration) claims to
  // support tenant B's service. callNext must still not cross the tenant line.
  counterForeign = await Counter.create({
    organizationId: orgA._id,
    branchId: branchA1._id,
    departmentId: deptA1._id,
    counterNumber: 'A-FOREIGN',
    supportedServiceIds: [serviceB._id],
  });

  counterOtherBranch = await Counter.create({
    organizationId: orgA._id,
    branchId: branchA2._id,
    departmentId: deptA2._id,
    counterNumber: 'A-OTHER-BRANCH',
    supportedServiceIds: [serviceA1._id],
  });

  staffA = await User.create({
    name: 'Legacy Staff A', email: 'legacy.staff.a@qa.com', password: 'Password123!',
    role: ROLES.STAFF, organizationId: orgA._id, assignedBranchId: branchA1._id,
  });
  staffToken = await login('legacy.staff.a@qa.com');

  staffNoOrg = await User.create({
    name: 'Legacy Staff No Org', email: 'legacy.staff.noorg@qa.com', password: 'Password123!',
    role: ROLES.STAFF, organizationId: null,
  });
  staffNoOrgToken = await login('legacy.staff.noorg@qa.com');

  customer = await User.create({
    name: 'Customer', email: 'legacy.customer@qa.com', password: 'Password123!',
    role: ROLES.CUSTOMER,
  });
  customerToken = await login('legacy.customer@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ── BUG-01: cross-tenant status mutation ──────────────────────────────────

test('legacy STAFF cannot cancel another organization\'s ticket', async () => {
  const entry = await makeEntry({
    queue: queueB, org: orgB, branch: branchB, service: serviceB, token: 'B-CROSS-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('unaffiliated legacy STAFF (no organization) cannot mutate any ticket', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'A-NOORG-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffNoOrgToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('CUSTOMER cannot mutate a ticket through the staff status route', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'A-CUST-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('legacy STAFF can mutate a ticket in their own assigned branch', async () => {
  const entry = await makeEntry({
    queue: queueA1, org: orgA, branch: branchA1, service: serviceA1, token: 'A-OWN-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, QUEUE_ENTRY_STATUS.CANCELLED);
});

test('legacy STAFF cannot mutate a ticket in an unassigned branch of their own org', async () => {
  const entry = await makeEntry({
    queue: queueA2, org: orgA, branch: branchA2, service: serviceA1, token: 'A-OTHERBRANCH-1',
  });

  const res = await request(app)
    .patch(`/api/queues/entries/${entry._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.CANCELLED });

  assert.equal(res.status, 403, JSON.stringify(res.body));
  const unchanged = await QueueEntry.findById(entry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

// ── BUG-01: callNext must not claim a foreign tenant's ticket ─────────────

test('callNext never claims a ticket outside the counter organization', async () => {
  // Earlier tests in this file intentionally leave own-org tickets WAITING
  // (they assert "unchanged"). Clear them so this assertion is about tenant
  // isolation rather than test ordering.
  await QueueEntry.updateMany(
    { organizationId: orgA._id, status: QUEUE_ENTRY_STATUS.WAITING },
    { $set: { status: QUEUE_ENTRY_STATUS.CANCELLED } }
  );

  const foreignEntry = await makeEntry({
    queue: queueB, org: orgB, branch: branchB, service: serviceB, token: 'B-CALLNEXT-1',
  });

  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterForeign._id.toString() });

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.entry, null);

  const unchanged = await QueueEntry.findById(foreignEntry._id);
  assert.equal(unchanged.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('legacy STAFF cannot call next on a counter in an unassigned branch', async () => {
  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterOtherBranch._id.toString() });

  assert.equal(res.status, 403, JSON.stringify(res.body));
});

// ── BUG-12: recall is tenant + branch scoped ─────────────────────────────

test('recall returns 404 for a ticket in another organization', async () => {
  const entry = await makeEntry({
    queue: queueB, org: orgB, branch: branchB, service: serviceB, token: 'B-RECALL-1',
    status: QUEUE_ENTRY_STATUS.CALLED,
  });

  const res = await request(app)
    .post(`/api/queues/entries/${entry._id}/recall`)
    .set('Authorization', `Bearer ${staffToken}`);

  assert.equal(res.status, 404, JSON.stringify(res.body));
});

test('recall rejects a ticket in an unassigned branch of the same org', async () => {
  const entry = await makeEntry({
    queue: queueA2, org: orgA, branch: branchA2, service: serviceA1, token: 'A-RECALL-BRANCH-1',
    status: QUEUE_ENTRY_STATUS.CALLED,
  });

  const res = await request(app)
    .post(`/api/queues/entries/${entry._id}/recall`)
    .set('Authorization', `Bearer ${staffToken}`);

  assert.equal(res.status, 403, JSON.stringify(res.body));
});
