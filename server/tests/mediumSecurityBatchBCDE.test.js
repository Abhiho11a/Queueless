/**
 * Phase 4.4 Batch B/C/D/E regression tests:
 *  - BUG-16: counter foreign-reference validation + org deletion cascade
 *  - BUG-17: guard ordering for membership-only roles (staff + analytics)
 *  - BUG-18: Super Admin queue/appointment operations (ENFORCED)
 *  - BUG-19: invitation scope defaults + visibility
 *  - BUG-21: error/validation leakage
 *
 * Individual describes keep fixtures isolated per concern; env is ENFORCED.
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
const Counter = require('../src/models/Counter');
const Queue = require('../src/models/Queue');
const { QueueEntry } = require('../src/models/QueueEntry');
const { Appointment } = require('../src/models/Appointment');
const SlotReservation = require('../src/models/SlotReservation');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const AuditLog = require('../src/models/AuditLog');
const { errorHandler } = require('../src/middleware/error.middleware');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
const fx = {};

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

const makeUser = (overrides) =>
  User.create({ name: 'User', password: 'Password123!', ...overrides });

async function makeTenant(prefix, { withService = true } = {}) {
  const org = await Organization.create({ name: `${prefix} Org`, slug: `${prefix}-org`, industryType: 'RETAIL' });
  const branch = await Branch.create({ organizationId: org._id, name: `${prefix} Branch`, code: prefix.toUpperCase() });
  const branch2 = await Branch.create({ organizationId: org._id, name: `${prefix} Branch 2`, code: `${prefix.toUpperCase()}B` });
  const dept = await Department.create({ organizationId: org._id, branchId: branch._id, name: `${prefix} Dept`, code: `${prefix.toUpperCase()}D` });
  const dept2 = await Department.create({ organizationId: org._id, branchId: branch2._id, name: `${prefix} Dept 2`, code: `${prefix.toUpperCase()}E` });
  const service = withService
    ? await Service.create({ organizationId: org._id, branchId: branch._id, departmentId: dept._id, name: `${prefix} Service`, prefix: prefix.toUpperCase() })
    : null;
  return { org, branch, branch2, dept, dept2, service };
}

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.init(), OrganizationMembership.init(), BranchAssignment.init(),
    OrganizationInvitation.init(), AuditLog.init(),
  ]);

  // BUG-16 counter fixtures: tenant A (with legacy org admin for hierarchy
  // routes in ENFORCED via membership) + tenant B for foreign references.
  Object.assign(fx, await makeTenant('ca'));
  fx.b = await makeTenant('cb');

  const adminA = await makeUser({
    name: 'Counter Admin', email: 'counter.admin@qa.com',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: fx.org._id,
  });
  await OrganizationMembership.create({
    userId: adminA._id, organizationId: fx.org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  fx.adminAToken = await login('counter.admin@qa.com');

  // BUG-17: membership-only manager (legacy role CUSTOMER, ORG_WIDE manager
  // membership — an org can only have one ACTIVE OWNER, hence manager here;
  // managers hold the same TEAM_VIEW_MEMBERS/ANALYTICS_ORG permissions).
  const membershipOnlyOwner = await makeUser({
    name: 'Membership Only Manager', email: 'membership.only.owner@qa.com',
    role: ROLES.CUSTOMER,
  });
  await OrganizationMembership.create({
    userId: membershipOnlyOwner._id, organizationId: fx.org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER, status: MEMBERSHIP_STATUS.ACTIVE,
    managerScope: MANAGER_SCOPE.ORG_WIDE,
  });
  fx.membershipOnlyToken = await login('membership.only.owner@qa.com');

  // BUG-19 fixtures: selected-branch manager (branch A only) + branch manager (branch2).
  const managerSelected = await makeUser({
    name: 'Selected Manager', email: 'mgr.selected@qa.com',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: fx.org._id,
  });
  await OrganizationMembership.create({
    userId: managerSelected._id, organizationId: fx.org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER, status: MEMBERSHIP_STATUS.ACTIVE,
    managerScope: MANAGER_SCOPE.SELECTED_BRANCHES, branchIds: [fx.branch._id],
  });
  fx.managerSelectedToken = await login('mgr.selected@qa.com');

  const branchManager = await makeUser({
    name: 'Branch Manager Two', email: 'branchmgr.two@qa.com',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: fx.org._id,
  });
  const bmMembership = await OrganizationMembership.create({
    userId: branchManager._id, organizationId: fx.org._id,
    role: MEMBERSHIP_ROLES.BRANCH_MANAGER, status: MEMBERSHIP_STATUS.ACTIVE, branchIds: [fx.branch2._id],
  });
  await BranchAssignment.create({
    membershipId: bmMembership._id, organizationId: fx.org._id, branchId: fx.branch2._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: adminA._id,
  });
  fx.branchManagerToken = await login('branchmgr.two@qa.com');

  // Super Admin via secure bootstrap/activate (BUG-18 + BUG-16 deletion).
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');
  const { admin, activationToken } = await bootstrapSuperAdmin({ email: 'root.super@qa.com' });
  const activateRes = await request(app)
    .post('/api/auth/super-admin/activate')
    .send({ email: admin.email, token: activationToken, password: 'SuperSecure123!' });
  assert.equal(activateRes.status, 200, JSON.stringify(activateRes.body));
  fx.superToken = await login('root.super@qa.com', 'SuperSecure123!');

  // BUG-18 queue/appointment fixtures in fx.org.
  fx.counter = await Counter.create({
    organizationId: fx.org._id, branchId: fx.branch._id, departmentId: fx.dept._id,
    counterNumber: 'PC1', supportedServiceIds: [fx.service._id],
  });
  fx.queue = await Queue.create({
    organizationId: fx.org._id, branchId: fx.branch._id, serviceId: fx.service._id,
    date: new Date().toISOString().split('T')[0],
  });
  fx.appointmentCustomer = await makeUser({
    name: 'Desk Customer', email: 'desk.customer@qa.com', role: ROLES.CUSTOMER,
  });
  fx.appointment = await Appointment.create({
    organizationId: fx.org._id, branchId: fx.branch._id, serviceId: fx.service._id,
    customerId: fx.appointmentCustomer._id,
    customerName: 'Desk Customer', customerPhone: '9000000000',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: { startTime: '10:00', endTime: '10:30' },
    status: 'BOOKED',
  });
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ── BUG-16: counter reference integrity ───────────────────────────────────

test('BUG-16: counter creation uses organization-owned counters without legacy hierarchy requirements', async () => {
  const created = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      name: 'Main Counter',
      category: 'Customer Service',
      branchId: String(fx.branch._id),
      departmentId: String(fx.dept._id),
      counterNumber: 'OK-1',
      supportedServiceIds: [String(fx.service._id)],
    });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.organizationId, String(fx.org._id));
  assert.equal(created.body.data.branchId, null);
  assert.equal(created.body.data.departmentId, null);

  const secondCounter = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      name: 'Priority Counter',
      category: 'Appointments',
      description: 'Handles priority customers',
      maxQueueCapacity: 25,
      estimatedServiceDuration: 12,
    });
  assert.equal(secondCounter.status, 201, JSON.stringify(secondCounter.body));
});

// ── BUG-16: organization deletion cascade ─────────────────────────────────

test('BUG-16: organization deletion removes all tenant data transactionally', async () => {
  const doomed = await makeTenant('del');
  const doomedUser = await makeUser({
    name: 'Doomed Member', email: 'doomed.member@qa.com',
    role: ROLES.STAFF, organizationId: doomed.org._id, assignedBranchId: doomed.branch._id,
  });
  const membership = await OrganizationMembership.create({
    userId: doomedUser._id, organizationId: doomed.org._id,
    role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE, branchIds: [doomed.branch._id],
  });
  await BranchAssignment.create({
    membershipId: membership._id, organizationId: doomed.org._id, branchId: doomed.branch._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: doomedUser._id,
  });
  await OrganizationInvitation.create({
    organizationId: doomed.org._id, email: 'pending@qa.com', intendedRole: MEMBERSHIP_ROLES.STAFF,
    branchIds: [doomed.branch._id], status: 'PENDING', tokenHash: 'x'.repeat(64),
    expiresAt: new Date(Date.now() + 3600000), invitedBy: doomedUser._id,
  });
  const doomedCounter = await Counter.create({
    organizationId: doomed.org._id, branchId: doomed.branch._id, departmentId: doomed.dept._id,
    counterNumber: 'DC1', supportedServiceIds: [doomed.service._id],
  });
  const doomedQueue = await Queue.create({
    organizationId: doomed.org._id, branchId: doomed.branch._id, serviceId: doomed.service._id,
    date: new Date().toISOString().split('T')[0],
  });
  await QueueEntry.create({
    organizationId: doomed.org._id, branchId: doomed.branch._id, serviceId: doomed.service._id,
    queueId: doomedQueue._id, customerName: 'Doomed Guest', customerPhone: '9000000000',
    tokenNumber: 'DEL-1', sequenceNumber: 1, date: doomedQueue.date, status: 'WAITING',
  });
  await Appointment.create({
    organizationId: doomed.org._id, branchId: doomed.branch._id, serviceId: doomed.service._id,
    customerId: doomedUser._id,
    customerName: 'Doomed Appt', customerPhone: '9000000000', appointmentDate: doomedQueue.date,
    timeSlot: { startTime: '09:00', endTime: '09:30' }, status: 'BOOKED',
  });
  await SlotReservation.create({
    serviceId: doomed.service._id, appointmentDate: doomedQueue.date, startTime: '09:00', capacity: 2, reserved: 1,
  });
  void doomedCounter;

  const res = await request(app)
    .delete(`/api/super-admin/organizations/${doomed.org._id}`)
    .set('Authorization', `Bearer ${fx.superToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));

  assert.equal(await Organization.findById(doomed.org._id), null);
  assert.equal(await Branch.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await Department.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await Service.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await Counter.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await Queue.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await QueueEntry.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await Appointment.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await SlotReservation.countDocuments({ serviceId: doomed.service._id }), 0);
  assert.equal(await OrganizationMembership.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await BranchAssignment.countDocuments({ organizationId: doomed.org._id }), 0);
  assert.equal(await OrganizationInvitation.countDocuments({ organizationId: doomed.org._id }), 0);

  // User account survives with nulled tenant references; audit trail persists.
  const survivingUser = await User.findById(doomedUser._id);
  assert.ok(survivingUser);
  assert.equal(survivingUser.organizationId, null);
  assert.equal(survivingUser.assignedBranchId, null);
  assert.equal(await AuditLog.countDocuments({ organizationId: doomed.org._id, action: 'ORGANIZATION_DELETED' }), 1);

  // The other tenant is untouched.
  assert.ok(await Organization.findById(fx.org._id));
});

// ── BUG-17: guard ordering ────────────────────────────────────────────────

test('BUG-17: membership-only owner can list staff and view org analytics', async () => {
  const staffRes = await request(app)
    .get('/api/staff')
    .set('Authorization', `Bearer ${fx.membershipOnlyToken}`);
  assert.equal(staffRes.status, 200, JSON.stringify(staffRes.body));

  const analyticsRes = await request(app)
    .get('/api/analytics/overview')
    .set('Authorization', `Bearer ${fx.membershipOnlyToken}`);
  assert.equal(analyticsRes.status, 200, JSON.stringify(analyticsRes.body));
  assert.ok(analyticsRes.body.data.summary);
});

test('BUG-17: user without membership/legacy role is still denied (ENFORCED)', async () => {
  await User.create({
    name: 'Plain Customer', email: 'plain.customer@qa.com', password: 'Password123!', role: ROLES.CUSTOMER,
  });
  const token = await login('plain.customer@qa.com');
  const res = await request(app).get('/api/staff').set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 403, JSON.stringify(res.body));
});

// ── BUG-18: Super Admin desk operations ───────────────────────────────────

test('BUG-18: Super Admin can operate queue desks across tenants', async () => {
  const joined = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(fx.service._id), customerName: 'Platform Guest', customerPhone: '9500000001' });
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const entryId = joined.body.data.entry._id;

  const waiting = await request(app)
    .get('/api/queues/waiting')
    .query({ serviceIds: String(fx.service._id) })
    .set('Authorization', `Bearer ${fx.superToken}`);
  assert.equal(waiting.status, 200, JSON.stringify(waiting.body));

  const called = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${fx.superToken}`)
    .send({ counterId: String(fx.counter._id) });
  assert.equal(called.status, 200, JSON.stringify(called.body));
  assert.equal(String(called.body.data.entry._id), String(entryId));

  const recalled = await request(app)
    .post(`/api/queues/entries/${entryId}/recall`)
    .set('Authorization', `Bearer ${fx.superToken}`);
  assert.equal(recalled.status, 200, JSON.stringify(recalled.body));

  const started = await request(app)
    .patch(`/api/queues/entries/${entryId}/status`)
    .set('Authorization', `Bearer ${fx.superToken}`)
    .send({ status: 'IN_SERVICE' });
  assert.equal(started.status, 200, JSON.stringify(started.body));
});

test('BUG-18: Super Admin can confirm desk appointments', async () => {
  const res = await request(app)
    .patch(`/api/appointments/desk/${fx.appointment._id}/confirm`)
    .set('Authorization', `Bearer ${fx.superToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'CONFIRMED');
});

// ── BUG-19: invitation defaults + visibility ──────────────────────────────

test('BUG-19: manager invitation without explicit scope defaults to SELECTED_BRANCHES', async () => {
  const res = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      email: 'mgr.default.scope@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      branchIds: [String(fx.branch._id)],
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  const invitation = await OrganizationInvitation.findOne({ email: 'mgr.default.scope@qa.com' });
  assert.equal(invitation.managerScope, MANAGER_SCOPE.SELECTED_BRANCHES);

  const noBranches = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      email: 'mgr.default.nobranch@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
    });
  assert.equal(noBranches.status, 400, JSON.stringify(noBranches.body));
});

test('BUG-19: org-wide invitations are not visible to branch-scoped viewers', async () => {
  // Org-wide manager invitation (no branches) + branch-scoped staff invitation.
  const wide = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      email: 'mgr.wide.hidden@qa.com',
      intendedRole: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      managerScope: MANAGER_SCOPE.ORG_WIDE,
    });
  assert.equal(wide.status, 201, JSON.stringify(wide.body));

  const scoped = await request(app)
    .post('/api/invitations')
    .set('Authorization', `Bearer ${fx.adminAToken}`)
    .send({
      email: 'staff.scoped.visible@qa.com',
      intendedRole: MEMBERSHIP_ROLES.STAFF,
      branchIds: [String(fx.branch._id)],
    });
  assert.equal(scoped.status, 201, JSON.stringify(scoped.body));

  // Branch manager of branch2 must NOT see the org-wide (or branch1) invites.
  const bmList = await request(app)
    .get('/api/invitations')
    .set('Authorization', `Bearer ${fx.branchManagerToken}`);
  assert.equal(bmList.status, 200, JSON.stringify(bmList.body));
  const bmEmails = bmList.body.data.invitations.map((i) => i.email);
  assert.equal(bmEmails.includes('mgr.wide.hidden@qa.com'), false);
  assert.equal(bmEmails.includes('staff.scoped.visible@qa.com'), false);

  // Selected-branch manager (branch1) sees the branch1 staff invite but not org-wide.
  const mgrList = await request(app)
    .get('/api/invitations')
    .set('Authorization', `Bearer ${fx.managerSelectedToken}`);
  assert.equal(mgrList.status, 200, JSON.stringify(mgrList.body));
  const mgrEmails = mgrList.body.data.invitations.map((i) => i.email);
  assert.equal(mgrEmails.includes('staff.scoped.visible@qa.com'), true);
  assert.equal(mgrEmails.includes('mgr.wide.hidden@qa.com'), false);

  // Owner sees everything.
  const ownerList = await request(app)
    .get('/api/invitations')
    .set('Authorization', `Bearer ${fx.adminAToken}`);
  const ownerEmails = ownerList.body.data.invitations.map((i) => i.email);
  assert.equal(ownerEmails.includes('mgr.wide.hidden@qa.com'), true);
});

// ── BUG-21: error leakage ─────────────────────────────────────────────────

test('BUG-21: validation errors never echo submitted secrets', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Leak Test', email: 'not-an-email', password: 'DistinctivePass99!' });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.equal(JSON.stringify(res.body).includes('DistinctivePass99!'), false);
  const errors = res.body.error || [];
  for (const item of errors) {
    assert.equal('value' in item, false, `validation error leaked value for ${item.field}`);
  }
});

test('BUG-21: 500 responses are masked generically', async () => {
  const err = new Error('connect ECONNREFUSED 10.0.0.5:27017 password=hunter2secret');
  err.statusCode = 500;
  let captured = null;
  const res = {
    status(code) { this._code = code; return this; },
    json(payload) { captured = { code: this._code, payload }; return this; },
  };
  errorHandler(err, { method: 'GET', originalUrl: '/api/boom' }, res, () => {});
  assert.equal(captured.code, 500);
  assert.equal(captured.payload.message, 'Internal server error. Please try again later.');
  assert.equal(JSON.stringify(captured.payload).includes('hunter2secret'), false);
  assert.equal(JSON.stringify(captured.payload).includes('10.0.0.5'), false);
});

test('BUG-21: CastError responses do not echo the bad identifier', async () => {
  const res = await request(app).get('/api/organizations/not-an-object-id/branches');
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(res.body.message, 'Invalid format for resource identifier.');
  assert.equal(JSON.stringify(res.body).includes('not-an-object-id'), false);
});
