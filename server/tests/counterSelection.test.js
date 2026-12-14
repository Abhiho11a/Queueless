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
const Queue = require('../src/models/Queue');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, BRANCH_ASSIGNMENT_STATUS } = require('../src/constants');

let stopTestDb;
let staffToken;
let org;
let branch;
let dept;
let service;
let counterA;
let counterB;
let counterInactive;

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);

  org = await Organization.create({
    name: 'Counter Test Org',
    slug: 'counter-test-org',
    industryType: 'RETAIL',
  });

  branch = await Branch.create({
    organizationId: org._id,
    name: 'Test Branch',
    code: 'TST',
  });

  dept = await Department.create({
    organizationId: org._id,
    branchId: branch._id,
    name: 'Test Department',
    code: 'TST',
  });

  service = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Test Service',
    prefix: 'TST',
    estimatedDurationMin: 10,
  });

  // Counter A - ACTIVE, supports service
  counterA = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Counter A',
    category: 'Service',
    counterNumber: 'Counter A',
    supportedServiceIds: [service._id],
    status: 'ACTIVE',
  });

  // Counter B - ACTIVE, supports service
  counterB = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Counter B',
    category: 'Service',
    counterNumber: 'Counter B',
    supportedServiceIds: [service._id],
    status: 'ACTIVE',
  });

  // Counter Inactive - does NOT support service / inactive
  counterInactive = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Counter Inactive',
    category: 'Service',
    counterNumber: 'Counter Inactive',
    supportedServiceIds: [service._id],
    status: 'INACTIVE',
  });

  const staff = await User.create({
    name: 'Staff User',
    email: 'staff@countertest.com',
    password: 'password123',
    role: ROLES.STAFF,
    organizationId: org._id,
    assignedBranchId: branch._id,
  });

  // ENFORCED membership authz requires an active membership and branch assignment
  // for staff queue operations (call-next/status). Keep staff role/scope minimal.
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

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'staff@countertest.com', password: 'password123' });
  staffToken = loginRes.body.data.token;
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('POST /api/queues/join with valid counterId assigns counter to entry', async () => {
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      counterId: counterA._id,
      customerName: 'Alice Smith',
      customerPhone: '+1-555-0100',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.entry.assignedCounterId.toString(), counterA._id.toString());
  assert.equal(res.body.data.entry.tokenNumber, 'TST-1');
});

test('POST /api/queues/join with invalid/foreign counterId is rejected', async () => {
  // Create a counter in a different org
  const foreignOrg = await Organization.create({
    name: 'Foreign Org',
    slug: 'foreign-org',
    industryType: 'RETAIL',
  });
  const foreignBranch = await Branch.create({
    organizationId: foreignOrg._id,
    name: 'Foreign Branch',
    code: 'FRN',
  });
  const foreignDept = await Department.create({
    organizationId: foreignOrg._id,
    branchId: foreignBranch._id,
    name: 'Foreign Dept',
    code: 'FRN',
  });
  const foreignService = await Service.create({
    organizationId: foreignOrg._id,
    branchId: foreignBranch._id,
    departmentId: foreignDept._id,
    name: 'Foreign Service',
    prefix: 'FRN',
    estimatedDurationMin: 10,
  });
  const foreignCounter = await Counter.create({
    organizationId: foreignOrg._id,
    branchId: foreignBranch._id,
    departmentId: foreignDept._id,
    counterNumber: 'Foreign Counter',
    supportedServiceIds: [foreignService._id],
    status: 'ACTIVE',
  });

  const res = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      counterId: foreignCounter._id,
      customerName: 'Evil User',
      customerPhone: '+1-555-0999',
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_COUNTER');
});

test('POST /api/queues/join with inactive counterId is rejected', async () => {
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      counterId: counterInactive._id,
      customerName: 'Inactive User',
      customerPhone: '+1-555-0888',
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_COUNTER');
});

test('POST /api/queues/join without counterId still works (backward compatibility)', async () => {
  const res = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Legacy User',
      customerPhone: '+1-555-0777',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.entry.assignedCounterId, null);
});

test('POST /api/queues/call-next prioritizes entries assigned to the calling counter', async () => {
  // Clean up previous entries for clean state
  await QueueEntry.deleteMany({ serviceId: service._id });

  // Join two tickets: one assigned to counterA, one unassigned (legacy)
  const resA = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      counterId: counterA._id,
      customerName: 'Counter A Customer',
      customerPhone: '+1-555-0111',
    });

  const resUnassigned = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Unassigned Customer',
      customerPhone: '+1-555-0222',
    });

  // Call next on counterA should pick the counterA-assigned ticket first
  const callRes = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterA._id });

  assert.equal(callRes.status, 200);
  assert.equal(callRes.body.data.entry.tokenNumber, resA.body.data.entry.tokenNumber);
  assert.equal(callRes.body.data.entry.status, QUEUE_ENTRY_STATUS.CALLED);
});

test('POST /api/queues/call-next falls back to unassigned entries when none assigned to counter', async () => {
  // Clean up previous entries for clean state
  await QueueEntry.deleteMany({ serviceId: service._id });
  await QueueEntry.deleteMany({ counterId: { $exists: true, $ne: null } });

  // Join an unassigned ticket
  const resUnassigned = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Fallback Customer',
      customerPhone: '+1-555-0333',
    });

  const callRes = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: counterB._id });

  assert.equal(callRes.status, 200);
  assert.equal(callRes.body.data.entry.tokenNumber, resUnassigned.body.data.entry.tokenNumber);
});

test('Concurrent joins with different counters remain atomic', async () => {
  const promises = [
    request(app)
      .post('/api/queues/join')
      .send({
        serviceId: service._id,
        counterId: counterA._id,
        customerName: 'Concurrent A',
        customerPhone: '+1-555-0401',
      }),
    request(app)
      .post('/api/queues/join')
      .send({
        serviceId: service._id,
        counterId: counterB._id,
        customerName: 'Concurrent B',
        customerPhone: '+1-555-0402',
      }),
    request(app)
      .post('/api/queues/join')
      .send({
        serviceId: service._id,
        counterId: counterA._id,
        customerName: 'Concurrent A2',
        customerPhone: '+1-555-0403',
      }),
  ];

  const results = await Promise.all(promises);

  // All should succeed
  for (const res of results) {
    assert.equal(res.status, 201);
  }

  // Verify each entry has the correct assigned counter
  const entryA1 = await QueueEntry.findById(results[0].body.data.entry._id);
  const entryB = await QueueEntry.findById(results[1].body.data.entry._id);
  const entryA2 = await QueueEntry.findById(results[2].body.data.entry._id);

  assert.equal(String(entryA1.assignedCounterId), String(counterA._id));
  assert.equal(String(entryB.assignedCounterId), String(counterB._id));
  assert.equal(String(entryA2.assignedCounterId), String(counterA._id));
});

test('Counter-specific waiting counts are accurate', async () => {
  // Clean up existing entries for this service/date
  await QueueEntry.deleteMany({ serviceId: service._id });

  // Join 2 tickets for counterA, 1 for counterB
  await request(app)
    .post('/api/queues/join')
    .send({ serviceId: service._id, counterId: counterA._id, customerName: 'CA-1', customerPhone: '+1-555-0501' });
  await request(app)
    .post('/api/queues/join')
    .send({ serviceId: service._id, counterId: counterA._id, customerName: 'CA-2', customerPhone: '+1-555-0502' });
  await request(app)
    .post('/api/queues/join')
    .send({ serviceId: service._id, counterId: counterB._id, customerName: 'CB-1', customerPhone: '+1-555-0503' });

  const countA = await QueueEntry.countDocuments({
    serviceId: service._id,
    status: QUEUE_ENTRY_STATUS.WAITING,
    assignedCounterId: counterA._id,
  });
  const countB = await QueueEntry.countDocuments({
    serviceId: service._id,
    status: QUEUE_ENTRY_STATUS.WAITING,
    assignedCounterId: counterB._id,
  });

  assert.equal(countA, 2);
  assert.equal(countB, 1);
});

test('Completed/cancelled entries are not counted as waiting', async () => {
  // Clean up previous entries for clean state
  await QueueEntry.deleteMany({ serviceId: service._id });

  // Create a ticket directly in COMPLETED status to verify it's not counted
  const entry = await QueueEntry.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    queueId: (await require('../src/models/Queue').findOne({ serviceId: service._id }))?._id,
    customerName: 'Completed User',
    customerPhone: '+1-555-0601',
    tokenNumber: 'TST-99',
    sequenceNumber: 99,
    date: new Date().toISOString().split('T')[0],
    entryType: 'WALK_IN',
    status: QUEUE_ENTRY_STATUS.COMPLETED,
    assignedCounterId: counterA._id,
    joinedAt: new Date(),
    activeTokenGroup: null,
  });

  const waitingCount = await QueueEntry.countDocuments({
    serviceId: service._id,
    status: QUEUE_ENTRY_STATUS.WAITING,
    assignedCounterId: counterA._id,
  });

  assert.equal(waitingCount, 0);
  assert.equal(entry.status, QUEUE_ENTRY_STATUS.COMPLETED);
});


