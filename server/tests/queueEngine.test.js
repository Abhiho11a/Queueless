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
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, BRANCH_ASSIGNMENT_STATUS } = require('../src/constants');

let stopTestDb;
let staffToken;
let org;
let branch;
let dept;
let service;
let counter;
let ticket1;
let ticket2;

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);

  // Create organization, branch, dept, service, counter
  org = await Organization.create({
    name: 'City National Bank',
    slug: 'city-national-bank',
    industryType: 'BANKING',
  });

  branch = await Branch.create({
    organizationId: org._id,
    name: 'Downtown Branch',
    code: 'DWTN',
  });

  dept = await Department.create({
    organizationId: org._id,
    branchId: branch._id,
    name: 'Teller Services',
    code: 'TEL',
  });

  service = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Cash Withdrawal & Deposit',
    prefix: 'CASH',
    estimatedDurationMin: 10,
  });

  const staff = await User.create({
    name: 'Teller John',
    email: 'john@citybank.com',
    password: 'password123',
    role: ROLES.STAFF,
    organizationId: org._id,
    assignedBranchId: branch._id,
  });

  const staffMembership = await OrganizationMembership.create({
    userId: staff._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMembership._id,
    organizationId: org._id,
    branchId: branch._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
  });

  counter = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    counterNumber: 'Teller 1',
    supportedServiceIds: [service._id],
    currentStaffId: staff._id,
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'john@citybank.com', password: 'password123' });
  staffToken = loginRes.body.data.token;
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('POST /api/queues/join - issues sequential, race-free tokens', async () => {
  const res1 = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Alice Smith',
      customerPhone: '+1-555-0100',
    });

  assert.equal(res1.status, 201);
  assert.equal(res1.body.data.entry.tokenNumber, 'CASH-1');
  assert.equal(res1.body.data.peopleAhead, 0);
  ticket1 = res1.body.data.entry;

  const res2 = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Bob Jones',
      customerPhone: '+1-555-0200',
    });

  assert.equal(res2.status, 201);
  assert.equal(res2.body.data.entry.tokenNumber, 'CASH-2');
  assert.equal(res2.body.data.peopleAhead, 1);
  ticket2 = res2.body.data.entry;
});

test('POST /api/queues/call-next - staff calls next waiting ticket atomically', async () => {
  const res = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counter._id });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.entry.tokenNumber, 'CASH-1');
  assert.equal(res.body.data.entry.status, QUEUE_ENTRY_STATUS.CALLED);
});

test('PATCH /api/queues/entries/:id/status - state machine transition engine', async () => {
  // Start service (CALLED -> IN_SERVICE)
  const res1 = await request(app)
    .patch(`/api/queues/entries/${ticket1._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.IN_SERVICE });

  assert.equal(res1.status, 200);
  assert.equal(res1.body.data.status, QUEUE_ENTRY_STATUS.IN_SERVICE);

  // Complete service (IN_SERVICE -> COMPLETED)
  const res2 = await request(app)
    .patch(`/api/queues/entries/${ticket1._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.COMPLETED });

  assert.equal(res2.status, 200);
  assert.equal(res2.body.data.status, QUEUE_ENTRY_STATUS.COMPLETED);

  // Reject invalid transition (COMPLETED -> WAITING)
  const res3 = await request(app)
    .patch(`/api/queues/entries/${ticket1._id}/status`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ status: QUEUE_ENTRY_STATUS.WAITING });

  assert.equal(res3.status, 400);
  assert.equal(res3.body.success, false);
});


