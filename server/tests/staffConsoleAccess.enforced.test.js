/**
 * BUG-07 regression tests (ENFORCED mode) — staff created through the product
 * must be able to enter and operate the staff console under authoritative
 * membership authorization, not just legacy fallbacks.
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
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let ownerToken;
let branchA;
let serviceA;
let counterA;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), OrganizationMembership.init(), BranchAssignment.init()]);

  const org = await Organization.create({ name: 'Enforced Staff Org', slug: 'enforced-staff-org', industryType: 'RETAIL' });
  branchA = await Branch.create({ organizationId: org._id, name: 'Main', code: 'EMAIN' });
  const dept = await Department.create({ organizationId: org._id, branchId: branchA._id, name: 'Desk', code: 'EDESK' });
  serviceA = await Service.create({
    organizationId: org._id, branchId: branchA._id, departmentId: dept._id,
    name: 'Enforced Service', prefix: 'GEN',
  });
  counterA = await Counter.create({
    organizationId: org._id, branchId: branchA._id, departmentId: dept._id,
    counterNumber: 'EC1', supportedServiceIds: [serviceA._id],
  });

  const owner = await User.create({
    name: 'Enforced Owner', email: 'staff.owner.enforced@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: org._id,
  });
  await OrganizationMembership.create({
    userId: owner._id, organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  ownerToken = await login('staff.owner.enforced@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-07 ENFORCED: created staff can log in and operate their assigned counter', async () => {
  const created = await request(app)
    .post('/api/staff')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Enforced Operator', email: 'operator.enforced@qa.com', password: 'OperatorPass1!',
      assignedBranchId: String(branchA._id),
    });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const staffToken = await login('operator.enforced@qa.com', 'OperatorPass1!');

  const membershipsRes = await request(app)
    .get('/api/me/memberships')
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(membershipsRes.status, 200, JSON.stringify(membershipsRes.body));
  assert.equal(
    membershipsRes.body.data.memberships.some((m) => m.role === 'STAFF' && m.status === 'ACTIVE'),
    true
  );

  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(serviceA._id), customerName: 'Walk In', customerPhone: '9222222222' });
  assert.equal(join.status, 201, JSON.stringify(join.body));

  const callNext = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: String(counterA._id) });
  assert.equal(callNext.status, 200, JSON.stringify(callNext.body));
  assert.equal(callNext.body.data.entry.status, 'CALLED');
});
