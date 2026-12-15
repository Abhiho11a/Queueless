/**
 * Phase 4.4 Batch A regression tests — queue concurrency & lifecycle
 * integrity (BUG-10, BUG-11, BUG-13, BUG-14, BUG-23, BUG-24) in LEGACY mode.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'LEGACY';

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
const { ROLES } = require('../src/constants');

const todayStr = () => new Date().toISOString().split('T')[0];

let stopTestDb;
let org;
let branch;
let inactiveBranch;
let dept;
let service;
let cappedService;
let freshService;
let inactiveService;
let counter;
let pausedCounter;
let staffToken;
let customer;
let customerToken;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

const join = (serviceId, phone, name = 'Guest') =>
  request(app).post('/api/queues/join').send({ serviceId: String(serviceId), customerName: name, customerPhone: phone });

const patchStatus = (entryId, status, token = staffToken) =>
  request(app).patch(`/api/queues/entries/${entryId}/status`).set('Authorization', `Bearer ${token}`).send({ status });

const callNext = (counterId, body = {}) =>
  request(app).post('/api/queues/call-next').set('Authorization', `Bearer ${staffToken}`).send({ counterId: String(counterId), ...body });

let phoneCounter = 9400000000;
const nextPhone = () => String(++phoneCounter);

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);
  await Promise.all([User.init(), Branch.init(), Service.init(), Department.init(), Counter.init(), Queue.init(), QueueEntry.init()]);

  org = await Organization.create({ name: 'Queue Integrity Org', slug: 'qi-org', industryType: 'RETAIL' });
  branch = await Branch.create({ organizationId: org._id, name: 'Main', code: 'QMAIN' });
  inactiveBranch = await Branch.create({ organizationId: org._id, name: 'Closed Branch', code: 'QCLOSED', status: 'INACTIVE' });
  dept = await Department.create({ organizationId: org._id, branchId: branch._id, name: 'Desk', code: 'QDESK' });
  const deptInactive = await Department.create({ organizationId: org._id, branchId: inactiveBranch._id, name: 'Closed Dept', code: 'QCLOSEDD' });

  service = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Main Service', prefix: 'GEN' });
  cappedService = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Capped Service', prefix: 'CAP', dailyCapacity: 3 });
  freshService = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Fresh Service', prefix: 'FRE' });
  inactiveService = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Inactive Service', prefix: 'INA', status: 'INACTIVE' });
  const orphanBranchService = await Service.create({
    organizationId: org._id, branchId: new mongoose.Types.ObjectId(), departmentId: dept._id, name: 'Orphan Branch Service', prefix: 'ORB',
  });
  test.__orphanBranchService = orphanBranchService;
  await Service.create({ organizationId: org._id, branchId: inactiveBranch._id, departmentId: deptInactive._id, name: 'Closed Branch Service', prefix: 'CLO' });
  test.__closedBranchServiceId = (await Service.findOne({ prefix: 'CLO' }))._id;

  const suspendedOrg = await Organization.create({ name: 'Suspended Org', slug: 'qi-suspended', industryType: 'RETAIL', status: 'SUSPENDED' });
  const suspendedBranch = await Branch.create({ organizationId: suspendedOrg._id, name: 'S Branch', code: 'SBR' });
  const suspendedDept = await Department.create({ organizationId: suspendedOrg._id, branchId: suspendedBranch._id, name: 'S Dept', code: 'SDEP' });
  test.__suspendedService = await Service.create({
    organizationId: suspendedOrg._id, branchId: suspendedBranch._id, departmentId: suspendedDept._id, name: 'Suspended Service', prefix: 'SUS',
  });

  const walkInOrg = await Organization.create({
    name: 'No Walkin Org', slug: 'qi-nowalkin', industryType: 'RETAIL', settings: { allowWalkIns: false },
  });
  const walkInBranch = await Branch.create({ organizationId: walkInOrg._id, name: 'W Branch', code: 'WBR' });
  const walkInDept = await Department.create({ organizationId: walkInOrg._id, branchId: walkInBranch._id, name: 'W Dept', code: 'WDEP' });
  test.__walkInService = await Service.create({
    organizationId: walkInOrg._id, branchId: walkInBranch._id, departmentId: walkInDept._id, name: 'Walkin Service', prefix: 'WAK',
  });

  counter = await Counter.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id,
    counterNumber: 'QC1', supportedServiceIds: [service._id],
  });
  pausedCounter = await Counter.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id,
    counterNumber: 'QC2', supportedServiceIds: [service._id], status: 'PAUSED',
  });

  await User.create({
    name: 'QI Staff', email: 'qi.staff@qa.com', password: 'Password123!',
    role: ROLES.STAFF, organizationId: org._id, assignedBranchId: branch._id, currentStaffId: undefined,
  });
  staffToken = await login('qi.staff@qa.com');

  customer = await User.create({ name: 'QI Customer', email: 'qi.customer@qa.com', password: 'Password123!', role: ROLES.CUSTOMER });
  customerToken = await login('qi.customer@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

// ── BUG-10: capacity claim is atomic ──────────────────────────────────────

test('BUG-10: concurrent joins cannot overshoot dailyCapacity', async () => {
  const results = await Promise.all(
    Array.from({ length: 8 }, () => join(cappedService._id, nextPhone()))
  );
  const succeeded = results.filter((r) => r.status === 201);
  const rejected = results.filter((r) => r.status === 400);
  assert.equal(succeeded.length, 3, JSON.stringify(results.map((r) => r.status)));
  assert.equal(rejected.length, 5);

  const tokens = succeeded.map((r) => r.body.data.entry.tokenNumber).sort();
  assert.deepEqual(tokens, ['CAP-1', 'CAP-2', 'CAP-3']);

  const queue = await Queue.findOne({ serviceId: cappedService._id, date: todayStr() });
  assert.equal(queue.totalIssuedToday, 3);
});

// ── BUG-10: concurrent first-joins of the day do not 409 ──────────────────

test('BUG-10: concurrent first joins create exactly one daily queue', async () => {
  const results = await Promise.all(
    Array.from({ length: 6 }, () => join(freshService._id, nextPhone()))
  );
  assert.equal(results.every((r) => r.status === 201), true, JSON.stringify(results.map((r) => [r.status, r.body.message])));

  const tokens = results.map((r) => r.body.data.entry.tokenNumber).sort();
  assert.deepEqual(tokens, ['FRE-1', 'FRE-2', 'FRE-3', 'FRE-4', 'FRE-5', 'FRE-6']);
  assert.equal(await Queue.countDocuments({ serviceId: freshService._id }), 1);
});

test('BUG-10: concurrent joins by the same guest yield exactly one ticket', async () => {
  const phone = nextPhone();
  const results = await Promise.all(Array.from({ length: 4 }, () => join(service._id, phone)));
  assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results.map((r) => r.status)));
  assert.equal(results.filter((r) => r.status === 400).length, 3);
  assert.equal(await QueueEntry.countDocuments({ serviceId: service._id, customerPhone: phone, status: 'WAITING' }), 1);
});

// ── BUG-14: inactive/suspended/walk-in-disabled joins are rejected ────────

test('BUG-14: joins to inactive service / suspended org / inactive branch / walk-ins-off are rejected', async () => {
  const inactive = await join(inactiveService._id, nextPhone());
  assert.equal(inactive.status, 409, JSON.stringify(inactive.body));

  const suspended = await join(test.__suspendedService._id, nextPhone());
  assert.equal(suspended.status, 409, JSON.stringify(suspended.body));

  const closedBranch = await join(test.__closedBranchServiceId, nextPhone());
  assert.equal(closedBranch.status, 409, JSON.stringify(closedBranch.body));

  const walkInOff = await join(test.__walkInService._id, nextPhone());
  assert.equal(walkInOff.status, 409, JSON.stringify(walkInOff.body));

  const orphanBranch = await join(test.__orphanBranchService._id, nextPhone());
  assert.equal(orphanBranch.status, 404, JSON.stringify(orphanBranch.body));
});

// ── BUG-23: phone identity normalization ──────────────────────────────────

test('BUG-23: formatting variants of one phone number collide as one guest', async () => {
  const first = await join(service._id, '+91 98765-43210');
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.entry.customerPhone, '919876543210');

  const variantA = await join(service._id, '+919876543210');
  assert.equal(variantA.status, 400, JSON.stringify(variantA.body));

  const variantB = await join(service._id, '+91-98765-43210');
  assert.equal(variantB.status, 400, JSON.stringify(variantB.body));

  const invalid = await join(service._id, '123');
  assert.equal(invalid.status, 400, JSON.stringify(invalid.body));
});

// ── BUG-11: atomic transitions, counters, cursors, active-group ───────────

test('BUG-11: concurrent transitions apply exactly once (counters do not double-count)', async () => {
  const isoService = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Iso11 Service', prefix: 'IS11' });
  const isoCounter = await Counter.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id,
    counterNumber: 'ISO11', supportedServiceIds: [isoService._id],
  });

  const joined = await join(isoService._id, nextPhone());
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const entryId = joined.body.data.entry._id;

  const called = await callNext(isoCounter._id);
  assert.equal(called.status, 200, JSON.stringify(called.body));
  assert.equal(String(called.body.data.entry._id), String(entryId));

  const started = await patchStatus(entryId, 'IN_SERVICE');
  assert.equal(started.status, 200, JSON.stringify(started.body));

  const [a, b] = await Promise.all([patchStatus(entryId, 'COMPLETED'), patchStatus(entryId, 'COMPLETED')]);
  const statuses = [a.status, b.status];
  assert.equal(statuses.filter((status) => status === 200).length, 1, JSON.stringify([a.body, b.body]));
  const rejectedStatus = statuses.find((status) => status !== 200);
  assert.ok([400, 409].includes(rejectedStatus), JSON.stringify([a.body, b.body]));

  const queueDoc = await Queue.findOne({ serviceId: isoService._id, date: todayStr() });
  assert.equal(queueDoc.totalServedToday, 1);
});

test('BUG-11: terminal transition clears counter and queue cursors', async () => {
  const isoService = await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Iso11b Service', prefix: 'IS1B' });
  const isoCounter = await Counter.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id,
    counterNumber: 'ISO11B', supportedServiceIds: [isoService._id],
  });

  const joined = await join(isoService._id, nextPhone());
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const entryId = joined.body.data.entry._id;

  const called = await callNext(isoCounter._id);
  assert.equal(called.status, 200, JSON.stringify(called.body));
  assert.equal(String(called.body.data.entry._id), String(entryId));

  const counterAfterCall = await Counter.findById(isoCounter._id);
  assert.equal(String(counterAfterCall.currentServingEntryId), String(entryId));
  const queueAfterCall = await Queue.findOne({ serviceId: isoService._id, date: todayStr() });
  assert.equal(queueAfterCall.currentTokenNumber, joined.body.data.entry.tokenNumber);

  const skipped = await patchStatus(entryId, 'SKIPPED');
  assert.equal(skipped.status, 200, JSON.stringify(skipped.body));

  const counterAfter = await Counter.findById(isoCounter._id);
  assert.equal(counterAfter.currentServingEntryId, null);
  const queueAfter = await Queue.findOne({ serviceId: isoService._id, date: todayStr() });
  assert.equal(queueAfter.currentTokenNumber, null);
});

test('BUG-11: SKIPPED keeps activeTokenGroup until a truly terminal state', async () => {
  const phone = nextPhone();
  const joined = await join(service._id, phone);
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const entryId = joined.body.data.entry._id;

  const skipped = await patchStatus(entryId, 'SKIPPED');
  assert.equal(skipped.status, 200, JSON.stringify(skipped.body));
  const afterSkip = await QueueEntry.findById(entryId);
  assert.equal(afterSkip.activeTokenGroup, `P:${phone}`, 'SKIPPED must retain the active-token group');

  const rejoinWhileSkipped = await join(service._id, phone);
  assert.equal(rejoinWhileSkipped.status, 400, JSON.stringify(rejoinWhileSkipped.body));

  const rewaited = await patchStatus(entryId, 'WAITING');
  assert.equal(rewaited.status, 200, JSON.stringify(rewaited.body));

  const cancelled = await patchStatus(entryId, 'CANCELLED');
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  const afterCancel = await QueueEntry.findById(entryId);
  assert.equal(afterCancel.activeTokenGroup, null);

  const rejoinAfterCancel = await join(service._id, phone);
  assert.equal(rejoinAfterCancel.status, 201, JSON.stringify(rejoinAfterCancel.body));
});

// ── BUG-13: busy-counter guard + PAUSED preserved ─────────────────────────

test('BUG-13: callNext refuses to abandon the serving ticket without force', async () => {
  const first = await join(service._id, nextPhone());
  const second = await join(service._id, nextPhone());
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const called = await callNext(pausedCounter._id);
  assert.equal(called.status, 200, JSON.stringify(called.body));
  const firstEntryId = called.body.data.entry._id;

  // PAUSED status must be preserved by callNext (not forced to ACTIVE).
  const counterMid = await Counter.findById(pausedCounter._id);
  assert.equal(counterMid.status, 'PAUSED');

  const busy = await callNext(pausedCounter._id);
  assert.equal(busy.status, 409, JSON.stringify(busy.body));

  const stillCalled = await QueueEntry.findById(firstEntryId);
  assert.equal(stillCalled.status, 'CALLED');

  const forced = await callNext(pausedCounter._id, { force: true });
  assert.equal(forced.status, 200, JSON.stringify(forced.body));
  assert.notEqual(String(forced.body.data.entry._id), String(firstEntryId));

  const abandoned = await QueueEntry.findById(firstEntryId);
  assert.equal(abandoned.status, 'SKIPPED');

  // Clean up: skip the forced entry so the counter is free for later tests.
  await patchStatus(forced.body.data.entry._id, 'SKIPPED');
});

// ── BUG-24: orphaned tickets (deleted service) do not crash ───────────────

test('BUG-24: tracking and recall survive service deletion', async () => {
  const orphanService = await Service.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: 'Doomed Service', prefix: 'DOO',
  });
  const doomedCounter = await Counter.create({
    organizationId: org._id, branchId: branch._id, departmentId: dept._id,
    counterNumber: 'QDOOM', supportedServiceIds: [orphanService._id],
  });

  const joined = await join(orphanService._id, nextPhone());
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const entryId = joined.body.data.entry._id;

  const called = await callNext(doomedCounter._id);
  assert.equal(called.status, 200, JSON.stringify(called.body));

  await Service.findByIdAndDelete(orphanService._id);

  // Track as the owning customer: must be 200 (not a 500 null dereference).
  const tracked = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .set('Authorization', `Bearer ${customerToken}`);
  // The guest entry has no customerId, so staff track instead if customer is forbidden.
  const trackRes = tracked.status === 200
    ? tracked
    : await request(app).get(`/api/queues/entries/${entryId}/track`).set('Authorization', `Bearer ${staffToken}`);
  assert.equal(trackRes.status, 200, JSON.stringify(trackRes.body));
  assert.equal(trackRes.body.data.peopleAhead, 0);

  // Recall must fail cleanly with 409, not crash.
  const recalled = await request(app)
    .post(`/api/queues/entries/${entryId}/recall`)
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(recalled.status, 409, JSON.stringify(recalled.body));
});


