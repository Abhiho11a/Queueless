/**
 * Phase 2.6 — BranchAssignment CRUD + branch/staff scope tests.
 *
 * Covers:
 *   - Owner can create/list assignments (org-wide scope).
 *   - Branch Manager can only manage assignments within authorized branch.
 *   - Cross-branch assignment creation is rejected (403).
 *   - Assignment integrity: services/counters must belong to the branch (422).
 *   - Deactivate/reactivate within authorized branch.
 *   - Staff cannot manage assignments (403).
 *   - Desk appointments endpoint is branch-scoped.
 *   - Branch analytics endpoint is branch-scoped.
 *
 * Uses an isolated MongoMemoryServer; never touches a protected database.
 */

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, MANAGER_SCOPE, ORGANIZATION_LIFECYCLE } = require('../src/constants');

let mongoServer;
let orgId;
let branchA;
let branchB;
let deptA;
let serviceA;
let counterA;
let serviceB;
let ownerToken;
let bmToken; // branch manager token
let staffToken;
let staffMembershipId;
let bmMembershipId;

const makeUser = async ({ name, email, role = ROLES.CUSTOMER }) =>
  User.create({ name, email, password: 'Password123!', phone: '9000000000', role });

const login = async (email) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body?.data?.token || res.body?.token;
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await User.init();

  await makeUser({ name: 'Super Admin', email: 'a6-super@qa.com', role: ROLES.SUPER_ADMIN });
  const superToken = await login('a6-super@qa.com');

  await makeUser({ name: 'Owner', email: 'a6-owner@qa.com' });
  await makeUser({ name: 'Branch Manager', email: 'a6-bm@qa.com' });
  await makeUser({ name: 'Staff', email: 'a6-staff@qa.com' });

  // Create org through the real super-admin flow.
  const createRes = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Phase26 Co', industryType: 'HEALTHCARE', ownerEmail: 'a6-owner@qa.com', ownerName: 'Owner' });
  assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
  orgId = createRes.body.data.organization._id;

  const { Organization } = require('../src/models/Organization');
  const Branch = require('../src/models/Branch');
  const Department = require('../src/models/Department');
  const Service = require('../src/models/Service');
  const Counter = require('../src/models/Counter');

  await Organization.findByIdAndUpdate(orgId, { status: ORGANIZATION_LIFECYCLE.ACTIVE });

  branchA = await Branch.create({ organizationId: orgId, name: 'Branch A', code: 'A' });
  branchB = await Branch.create({ organizationId: orgId, name: 'Branch B', code: 'B' });

  deptA = await Department.create({ organizationId: orgId, branchId: branchA._id, name: 'Dept A', code: 'DA' });
  await Department.create({ organizationId: orgId, branchId: branchB._id, name: 'Dept B', code: 'DB' });

  serviceA = await Service.create({
    organizationId: orgId, branchId: branchA._id, departmentId: deptA._id,
    name: 'Service A', prefix: 'SA', estimatedDurationMin: 10,
  });
  serviceB = await Service.create({
    organizationId: orgId, branchId: branchB._id, departmentId: (await Department.findOne({ branchId: branchB._id }))._id,
    name: 'Service B', prefix: 'SB', estimatedDurationMin: 10,
  });

  counterA = await Counter.create({
    organizationId: orgId, branchId: branchA._id, departmentId: deptA._id,
    counterNumber: 'C1', supportedServiceIds: [serviceA._id], status: 'ACTIVE',
  });
  await Counter.create({
    organizationId: orgId, branchId: branchB._id,
    departmentId: (await Department.findOne({ branchId: branchB._id }))._id,
    counterNumber: 'C2', supportedServiceIds: [serviceB._id], status: 'ACTIVE',
  });

  // Memberships.
  const owner = await User.findOne({ email: 'a6-owner@qa.com' });
  await OrganizationMembership.create({
    userId: owner._id, organizationId: orgId,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE, activatedAt: new Date(),
  });

  const bm = await User.findOne({ email: 'a6-bm@qa.com' });
  bmMembershipId = (await OrganizationMembership.create({
    userId: bm._id, organizationId: orgId,
    role: MEMBERSHIP_ROLES.BRANCH_MANAGER,
    managerScope: MANAGER_SCOPE.SELECTED_BRANCHES,
    branchIds: [branchA._id],
    status: MEMBERSHIP_STATUS.ACTIVE, activatedAt: new Date(),
  }))._id;

  const staff = await User.findOne({ email: 'a6-staff@qa.com' });
  staffMembershipId = (await OrganizationMembership.create({
    userId: staff._id, organizationId: orgId,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE, activatedAt: new Date(),
  }))._id;

  // Branch manager assignment to branch A.
  await BranchAssignment.create({
    membershipId: bmMembershipId,
    organizationId: orgId,
    branchId: branchA._id,
    serviceIds: [serviceA._id],
    counterIds: [counterA._id],
    status: 'ACTIVE',
    assignedBy: owner._id,
    assignedAt: new Date(),
  });

  ownerToken = await login('a6-owner@qa.com');
  bmToken = await login('a6-bm@qa.com');
  staffToken = await login('a6-staff@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ── Owner: create/list ────────────────────────────────────────────────────
test('Owner can create a branch assignment (org-wide scope)', async () => {
  const res = await request(app)
    .post('/api/assignments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      membershipId: staffMembershipId,
      branchId: branchA._id,
      serviceIds: [serviceA._id],
      counterIds: [counterA._id],
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.branchId, String(branchA._id));
  assert.equal(res.body.data.status, 'ACTIVE');
});

test('Owner can list assignments', async () => {
  const res = await request(app)
    .get('/api/assignments')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.ok(res.body.data.length >= 1);
});

// ── Branch Manager: scope enforcement ─────────────────────────────────────
test('Branch Manager can list assignments in authorized branch', async () => {
  const res = await request(app)
    .get(`/api/assignments?branchId=${branchA._id}`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(Array.isArray(res.body.data));
});

test('Branch Manager cannot create an assignment for an unauthorized branch', async () => {
  const res = await request(app)
    .post('/api/assignments')
    .set('Authorization', `Bearer ${bmToken}`)
    .send({ membershipId: staffMembershipId, branchId: branchB._id });
  assert.equal(res.status, 403);
});

test('Branch Manager list does not leak cross-branch assignments', async () => {
  // Give a staff membership an assignment on branch B via owner, then ensure
  // the branch manager listing (no branchId) does not include it.
  const staffMem = await OrganizationMembership.findById(staffMembershipId);
  await BranchAssignment.create({
    membershipId: staffMembershipId,
    organizationId: orgId,
    branchId: branchB._id,
    serviceIds: [serviceB._id],
    status: 'ACTIVE',
    assignedBy: staffMem.userId,
    assignedAt: new Date(),
  });

  const res = await request(app)
    .get('/api/assignments')
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 200);
  const branchIds = res.body.data.map((appointment) =>
    String(appointment.branchId?._id || appointment.branchId)
  );
  assert.ok(!branchIds.includes(String(branchB._id)), 'branch B assignment leaked to branch manager');
});

// ── Integrity: service/counter must belong to branch ──────────────────────
test('Assignment is rejected when a service belongs to another branch', async () => {
  const res = await request(app)
    .post('/api/assignments')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      membershipId: staffMembershipId,
      branchId: branchA._id,
      serviceIds: [serviceB._id], // service B belongs to branch B
    });
  // Validation error (422) surfaced by the controller's ValidationError.
  assert.equal(res.status, 422);
});

// ── Deactivate / reactivate ──────────────────────────────────────────────
test('Branch Manager can deactivate and reactivate an in-scope assignment', async () => {
  const list = await request(app)
    .get(`/api/assignments?branchId=${branchA._id}`)
    .set('Authorization', `Bearer ${bmToken}`);
  const assignment = list.body.data.find((a) => String(a.membershipId) !== String(bmMembershipId)) || list.body.data[0];

  const deactivate = await request(app)
    .post(`/api/assignments/${assignment._id}/deactivate`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(deactivate.status, 200, JSON.stringify(deactivate.body));
  assert.equal(deactivate.body.data.status, 'INACTIVE');

  const reactivate = await request(app)
    .post(`/api/assignments/${assignment._id}/reactivate`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(reactivate.status, 200, JSON.stringify(reactivate.body));
  assert.equal(reactivate.body.data.status, 'ACTIVE');
});

// ── Staff cannot manage assignments ───────────────────────────────────────
test('Staff cannot manage branch assignments', async () => {
  const res = await request(app)
    .get('/api/assignments')
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(res.status, 403);
});

// ── Desk appointments: branch-scoped ──────────────────────────────────────
test('Branch Manager sees only appointments for authorized branches', async () => {
  const { Appointment } = require('../src/models/Appointment');
  const customer = await User.findOne({ email: 'a6-staff@qa.com' });
  await Appointment.create({
    organizationId: orgId, branchId: branchA._id, serviceId: serviceA._id,
    customerId: customer._id, customerName: 'Customer A', customerPhone: '9000000001',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: { startTime: '10:00', endTime: '10:10' },
    status: 'BOOKED',
  });
  await Appointment.create({
    organizationId: orgId, branchId: branchB._id, serviceId: serviceB._id,
    customerId: customer._id, customerName: 'Customer B', customerPhone: '9000000002',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: { startTime: '11:00', endTime: '11:10' },
    status: 'BOOKED',
  });

  const res = await request(app)
    .get('/api/appointments/desk')
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const branchIds = res.body.data.map((appointment) =>
    String(appointment.branchId?._id || appointment.branchId)
  );
  assert.ok(branchIds.every((b) => b === String(branchA._id)), 'cross-branch appointment leaked');
  assert.ok(!branchIds.includes(String(branchB._id)));
});

test('Desk appointments reject an out-of-scope service', async () => {
  const res = await request(app)
    .get(`/api/appointments/desk?serviceId=${serviceB._id}`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 403);
});

// ── Branch analytics ──────────────────────────────────────────────────────
test('Branch Manager can view analytics for an authorized branch', async () => {
  const res = await request(app)
    .get(`/api/analytics/branch/${branchA._id}/overview`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.summary);
});

test('Branch analytics rejects an unauthorized branch', async () => {
  const res = await request(app)
    .get(`/api/analytics/branch/${branchB._id}/overview`)
    .set('Authorization', `Bearer ${bmToken}`);
  assert.equal(res.status, 403);
});
