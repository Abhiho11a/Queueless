/**
 * Regression suite for the simplified Organization -> Counter architecture.
 *
 * Guarantees under test:
 *  - counters are created directly under an organization (no branchId /
 *    departmentId / serviceId dependency);
 *  - a single organization can own MANY counters (the legacy
 *    { branchId, counterNumber } unique index used to block the second one
 *    with "A record with this branchId already exists.");
 *  - a counter provisioned with its own handler produces a STAFF membership
 *    that can operate that counter without any branch assignment;
 *  - the same handler still cannot operate somebody else's counter.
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
const Counter = require('../src/models/Counter');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  ROLES,
} = require('../src/constants');
const membershipService = require('../src/services/membership.service');

let mongoServer;
let org;
let ownerToken;
let handlerToken;
let counterOne;
let counterTwo;

const login = async (email, password) => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), OrganizationMembership.init(), Counter.init()]);

  org = await Organization.create({
    name: 'Org Counter Independence',
    slug: 'org-counter-independence',
    industryType: 'RETAIL',
  });

  const owner = await User.create({
    name: 'Owner',
    email: 'owner.counterorg@qa.com',
    password: 'OwnerPass1!',
    role: ROLES.ORGANIZATION_ADMIN,
    organizationId: org._id,
  });
  await OrganizationMembership.create({
    userId: owner._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  ownerToken = await login('owner.counterorg@qa.com', 'OwnerPass1!');

  // Counter #1 is provisioned together with its own handler account.
  const first = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Front Desk',
      category: 'Reception',
      status: 'ACTIVE',
      adminEmail: 'handler.counterorg@qa.com',
      adminPassword: 'HandlerPass1!',
    });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  counterOne = first.body.data;

  // Counter #2 — same organization, no branch anywhere in the payload.
  const second = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Billing Desk', category: 'Billing', status: 'ACTIVE' });
  assert.equal(second.status, 201, JSON.stringify(second.body));
  counterTwo = second.body.data;

  handlerToken = await login('handler.counterorg@qa.com', 'HandlerPass1!');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('counters are organization-owned: no branchId, departmentId or service', () => {
  for (const counter of [counterOne, counterTwo]) {
    assert.equal(counter.organizationId, String(org._id));
    assert.equal(counter.branchId || null, null);
    assert.equal(counter.departmentId || null, null);
    assert.equal(counter.counterNumber || null, null);
  }
});

test('one organization can own multiple counters (legacy branchId unique index is gone)', async () => {
  const indexes = await Counter.collection.indexes();
  assert.equal(
    indexes.some((ix) => ix.name === 'branchId_1_counterNumber_1'),
    false,
    'legacy branchId/counterNumber unique index must not exist'
  );

  const list = await request(app)
    .get('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const names = list.body.data.map((c) => c.name);
  assert.equal(names.includes('Front Desk'), true);
  assert.equal(names.includes('Billing Desk'), true);
});

test('assigned handler membership carries the counter but no branch', async () => {
  const handler = await User.findOne({ email: 'handler.counterorg@qa.com' }).lean();
  const membership = await OrganizationMembership.findOne({
    userId: handler._id,
    organizationId: org._id,
  }).lean();

  assert.ok(membership, 'handler membership should exist');
  assert.equal((membership.branchIds || []).length, 0);
  assert.equal((membership.counterIds || []).map(String).includes(String(counterOne._id)), true);

  const scope = await membershipService.buildMembershipScope(membership);
  assert.equal(scope.orgWide, false);
  assert.equal(scope.branches.length, 0);
  assert.equal(scope.counters.includes(String(counterOne._id)), true);
});

test('counter-scoped handler can serve its own counter without a branch', async () => {
  const join = await request(app)
    .post('/api/queues/join')
    .send({
      counterId: String(counterOne._id),
      customerName: 'Counter Customer',
      customerPhone: '9876543210',
    });
  assert.equal(join.status, 201, JSON.stringify(join.body));

  const callNext = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${handlerToken}`)
    .send({ counterId: String(counterOne._id) });
  assert.equal(callNext.status, 200, JSON.stringify(callNext.body));
  assert.equal(callNext.body.data.entry.status, 'CALLED');

  const start = await request(app)
    .patch(`/api/queues/entries/${callNext.body.data.entry._id}/status`)
    .set('Authorization', `Bearer ${handlerToken}`)
    .send({ status: 'IN_SERVICE' });
  assert.equal(start.status, 200, JSON.stringify(start.body));

  const complete = await request(app)
    .patch(`/api/queues/entries/${callNext.body.data.entry._id}/status`)
    .set('Authorization', `Bearer ${handlerToken}`)
    .send({ status: 'COMPLETED' });
  assert.equal(complete.status, 200, JSON.stringify(complete.body));
});

test('counter-scoped handler cannot operate a counter assigned to someone else', async () => {
  const callNext = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${handlerToken}`)
    .send({ counterId: String(counterTwo._id) });
  assert.equal(callNext.status, 403, JSON.stringify(callNext.body));
});

test('counter names stay unique per organization', async () => {
  const duplicate = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ name: 'Front Desk', category: 'Reception' });
  assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
});
