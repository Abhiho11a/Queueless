const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Counter = require('../src/models/Counter');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS } = require('../src/constants');

let stopTestDb;
let adminToken;
let staffToken;
let org;
let foreignOrg;
let counterA;
let counterB;

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);

  org = await Organization.create({
    name: 'Direct Counter Org',
    slug: 'direct-counter-org',
    industryType: 'RETAIL',
  });

  foreignOrg = await Organization.create({
    name: 'Foreign Org',
    slug: 'foreign-org-direct',
    industryType: 'RETAIL',
  });

  // Org admin (for counter management)
  const admin = await User.create({
    name: 'Org Admin',
    email: 'admin@directcounter.com',
    password: 'password123',
    role: ROLES.ORGANIZATION_ADMIN,
    organizationId: org._id,
  });
  await OrganizationMembership.create({
    userId: admin._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });

  // Counters owned directly by the organization (no branch/department/service).
  counterA = await Counter.create({
    organizationId: org._id,
    name: 'Counter A',
    category: 'Cash Services',
    description: 'Deposits and withdrawals',
    status: 'ACTIVE',
  });

  counterB = await Counter.create({
    organizationId: org._id,
    name: 'Counter B',
    category: 'Support',
    description: 'General assistance',
    status: 'ACTIVE',
  });

  // Staff may serve only counter B.
  const staff = await User.create({
    name: 'Counter Staff',
    email: 'staff@directcounter.com',
    password: 'password123',
    role: ROLES.STAFF,
    organizationId: org._id,
  });
  await OrganizationMembership.create({
    userId: staff._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    counterIds: [counterB._id],
    status: MEMBERSHIP_STATUS.ACTIVE,
  });

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@directcounter.com', password: 'password123' });
  adminToken = adminLogin.body.data.token;

  const staffLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'staff@directcounter.com', password: 'password123' });
  staffToken = staffLogin.body.data.token;
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('POST /api/hierarchy/counters creates org-owned counter with name/category/description', async () => {
  const res = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Counter C',
      category: 'KYC',
      description: 'Account opening and verification',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.name, 'Counter C');
  assert.equal(res.body.data.category, 'KYC');
  assert.equal(res.body.data.description, 'Account opening and verification');
  assert.equal(String(res.body.data.organizationId), String(org._id));
  assert.equal(res.body.data.status, 'INACTIVE');
});

test('POST /api/hierarchy/counters rejects duplicate counter name in same org', async () => {
  const res = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Counter A',
      category: 'Duplicate',
    });

  assert.equal(res.status, 409);
});

test('POST /api/hierarchy/counters requires name and category', async () => {
  const resNoName = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ category: 'No Name' });
  assert.equal(resNoName.status, 422);

  const resNoCategory = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'No Category Counter' });
  assert.equal(resNoCategory.status, 422);
});

test('GET /api/hierarchy/counters lists only own organization counters', async () => {
  // Foreign org counter must not leak into this org's list.
  await Counter.create({
    organizationId: foreignOrg._id,
    name: 'Foreign Counter',
    category: 'Foreign',
    status: 'ACTIVE',
  });

  const res = await request(app)
    .get('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(res.status, 200);
  const names = res.body.data.map((c) => c.name);
  assert.ok(names.includes('Counter A'));
  assert.ok(!names.includes('Foreign Counter'));
});

test('PUT /api/hierarchy/counters/:id updates name/category/description', async () => {
  const res = await request(app)
    .put(`/api/hierarchy/counters/${counterB._id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Counter B Updated',
      category: 'Support Desk',
      description: 'Updated description',
    });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Counter B Updated');
  assert.equal(res.body.data.category, 'Support Desk');
  assert.equal(res.body.data.description, 'Updated description');

  // Restore for later tests.
  await Counter.findByIdAndUpdate(counterB._id, { name: 'Counter B', category: 'Support' });
});

test('PATCH /api/hierarchy/counters/:id/status activates and deactivates', async () => {
  const res = await request(app)
    .patch(`/api/hierarchy/counters/${counterB._id}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'INACTIVE' });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, 'INACTIVE');

  await Counter.findByIdAndUpdate(counterB._id, { status: 'ACTIVE' });
});

test('DELETE /api/hierarchy/counters/:id rejects cross-tenant deletion', async () => {
  const foreignCounter = await Counter.findOne({ organizationId: foreignOrg._id });
  const res = await request(app)
    .delete(`/api/hierarchy/counters/${foreignCounter._id}`)
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(res.status, 404);
});

test('POST /api/queues/join with counterId only (no serviceId) issues counter-wise token', async () => {
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      counterId: counterA._id,
      customerName: 'Direct Customer',
      customerPhone: '+1-555-1001',
    });

  assert.equal(res.status, 201);
  assert.equal(String(res.body.data.entry.counterId), String(counterA._id));
  assert.equal(String(res.body.data.entry.assignedCounterId), String(counterA._id));
  assert.equal(res.body.data.entry.serviceId, null);
  assert.ok(res.body.data.entry.tokenNumber.startsWith('Q-'));
});

test('POST /api/queues/join with foreign counterId is rejected', async () => {
  const foreignCounter = await Counter.findOne({ organizationId: foreignOrg._id });

  // Customer flow always knows its organization (resolved from slug);
  // a counter from another tenant must be rejected.
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      counterId: foreignCounter._id,
      organizationId: org._id,
      customerName: 'Foreign Customer',
      customerPhone: '+1-555-1002',
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_COUNTER');
});

test('POST /api/queues/join with inactive counterId is rejected', async () => {
  const inactive = await Counter.create({
    organizationId: org._id,
    name: 'Inactive Counter',
    category: 'Closed',
    status: 'INACTIVE',
  });

  const res = await request(app)
    .post('/api/queues/join')
    .send({
      counterId: inactive._id,
      customerName: 'Inactive Customer',
      customerPhone: '+1-555-1003',
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_COUNTER');
});

test('POST /api/queues/join without counterId or serviceId is rejected by validator', async () => {
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      customerName: 'No Counter Customer',
      customerPhone: '+1-555-1004',
    });

  assert.equal(res.status, 422);
});

test('Counter-specific waiting counts are isolated per counter', async () => {
  await QueueEntry.deleteMany({ organizationId: org._id });

  await request(app)
    .post('/api/queues/join')
    .send({ counterId: counterA._id, customerName: 'A1', customerPhone: '+1-555-2001' });
  await request(app)
    .post('/api/queues/join')
    .send({ counterId: counterA._id, customerName: 'A2', customerPhone: '+1-555-2002' });
  await request(app)
    .post('/api/queues/join')
    .send({ counterId: counterB._id, customerName: 'B1', customerPhone: '+1-555-2003' });

  const countA = await QueueEntry.countDocuments({
    counterId: counterA._id,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });
  const countB = await QueueEntry.countDocuments({
    counterId: counterB._id,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });

  assert.equal(countA, 2);
  assert.equal(countB, 1);
});

test('POST /api/queues/call-next only calls entries for the calling counter', async () => {
  await QueueEntry.deleteMany({ organizationId: org._id });

  const resA = await request(app)
    .post('/api/queues/join')
    .send({ counterId: counterA._id, customerName: 'A Customer', customerPhone: '+1-555-3001' });
  const resB = await request(app)
    .post('/api/queues/join')
    .send({ counterId: counterB._id, customerName: 'B Customer', customerPhone: '+1-555-3002' });

  // Call next on counter B must pick the B entry, not the A entry.
  const callRes = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterB._id });

  assert.equal(callRes.status, 200);
  assert.equal(callRes.body.data.entry.tokenNumber, resB.body.data.entry.tokenNumber);
  assert.equal(callRes.body.data.entry.status, QUEUE_ENTRY_STATUS.CALLED);

  // The A entry must still be waiting.
  const entryA = await QueueEntry.findById(resA.body.data.entry._id);
  assert.equal(entryA.status, QUEUE_ENTRY_STATUS.WAITING);
});

test('GET /api/hierarchy/public/counters/:counterId/live-stats returns counter stats', async () => {
  const res = await request(app)
    .get(`/api/hierarchy/public/counters/${counterA._id}/live-stats`);

  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Counter A');
  assert.equal(res.body.data.category, 'Cash Services');
  assert.equal(typeof res.body.data.totalWaiting, 'number');
  assert.equal(typeof res.body.data.estimatedWaitMinutes, 'number');
});

test('Legacy counter without name/category still works (counterNumber fallback)', async () => {
  const legacy = await Counter.create({
    organizationId: org._id,
    counterNumber: 'Legacy Desk',
    status: 'ACTIVE',
  });

  // Legacy records keep their counterNumber; a schema-level "Counter" default
  // would collide with the per-organization unique name index, so it is absent.
  assert.equal(legacy.name || null, null);
  assert.equal(legacy.counterNumber, 'Legacy Desk');
  assert.equal(legacy.category, 'General');

  const res = await request(app)
    .post('/api/queues/join')
    .send({
      counterId: legacy._id,
      customerName: 'Legacy Customer',
      customerPhone: '+1-555-4001',
    });

  assert.equal(res.status, 201);

  const stats = await request(app)
    .get(`/api/hierarchy/public/counters/${legacy._id}/live-stats`);
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.name, 'Legacy Desk');
});


