const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const Queue = require('../src/models/Queue');
const { QueueEntry } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS } = require('../src/constants');

let stopTestDb;
let adminToken;
let org;
let branch;
let dept;
let service;
let counter;

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);

  org = await Organization.create({
    name: 'Metropolis Bank',
    slug: 'metropolis-bank',
    industryType: 'BANKING',
    branding: { primaryColor: '#2563eb' },
  });

  branch = await Branch.create({
    organizationId: org._id,
    name: 'Downtown Branch',
    code: 'DT01',
  });

  dept = await Department.create({
    organizationId: org._id,
    branchId: branch._id,
    name: 'General Banking',
    code: 'GB',
  });

  service = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Cash Deposit',
    prefix: 'CSH',
    estimatedDurationMin: 10,
    status: 'ACTIVE',
  });

  counter = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    counterNumber: 'Counter 1',
    supportedServiceIds: [service._id],
    status: 'ACTIVE',
  });

  const admin = await User.create({
    name: 'Bank Admin',
    email: 'admin@metrobank.com',
    password: 'password123',
    role: ROLES.ORGANIZATION_ADMIN,
    organizationId: org._id,
  });

  // Membership-native authorization (ENFORCED): admin must have an active
  // organization membership with a role that grants analytics/QR permissions.
  await OrganizationMembership.create({
    userId: admin._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@metrobank.com', password: 'password123' });

  adminToken = loginRes.body.data.token;

  const todayStr = new Date().toISOString().split('T')[0];
  const queue = await Queue.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    date: todayStr,
    totalIssuedToday: 2,
    totalServedToday: 1,
    totalWaiting: 1,
  });

  // Create one served entry and one waiting entry
  await QueueEntry.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    queueId: queue._id,
    customerName: 'Alice',
    tokenNumber: 'CSH-1',
    sequenceNumber: 1,
    date: todayStr,
    status: 'COMPLETED',
    assignedCounterId: counter._id,
    joinedAt: new Date(Date.now() - 600000),
    calledAt: new Date(Date.now() - 300000),
    serviceStartedAt: new Date(Date.now() - 300000),
    serviceCompletedAt: new Date(),
    metrics: {
      waitTimeSeconds: 300,
      serviceTimeSeconds: 300,
      totalDurationSeconds: 600,
    },
  });

  await QueueEntry.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    queueId: queue._id,
    customerName: 'Bob',
    tokenNumber: 'CSH-2',
    sequenceNumber: 2,
    date: todayStr,
    status: 'WAITING',
    joinedAt: new Date(),
  });
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('GET /api/analytics/overview - returns organization queue analytics', async () => {
  const res = await request(app)
    .get('/api/analytics/overview')
    .set('Authorization', `Bearer ${adminToken}`);

  console.log('DIAG analytics/overview status=', res.status, 'body=', JSON.stringify(res.body));
  assert.equal(res.status, 200, `expected 200 got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true);
  assert.ok(res.body.data.summary);
  assert.equal(res.body.data.summary.totalIssued, 2);
  assert.equal(res.body.data.summary.totalServed, 1);
  assert.equal(res.body.data.summary.totalWaiting, 1);
  assert.ok(Array.isArray(res.body.data.hourlyDistribution));
  assert.ok(Array.isArray(res.body.data.servicesBreakdown));
  assert.ok(Array.isArray(res.body.data.countersBreakdown));
});

test('GET /api/qr/service/:serviceId - generates QR code data URL', async () => {
  const res = await request(app)
    .get(`/api/qr/service/${service._id}`)
    .set('Authorization', `Bearer ${adminToken}`);

  console.log('DIAG qr/service status=', res.status, 'body=', JSON.stringify(res.body));
  assert.equal(res.status, 200, `expected 200 got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true);
  assert.ok(res.body.data.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.ok(res.body.data.targetUrl.includes(service._id.toString()));
  assert.equal(res.body.data.service.name, 'Cash Deposit');
});

test('GET /api/qr/branch/:branchId - generates Branch QR code data URL', async () => {
  const res = await request(app)
    .get(`/api/qr/branch/${branch._id}`)
    .set('Authorization', `Bearer ${adminToken}`);

  console.log('DIAG qr/branch status=', res.status, 'body=', JSON.stringify(res.body));
  assert.equal(res.status, 200, `expected 200 got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.success, true);
  assert.ok(res.body.data.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.ok(res.body.data.targetUrl.includes(branch._id.toString()));
  assert.equal(res.body.data.branch.name, 'Downtown Branch');
});


