/**
 * BUG-04 regression tests — QR generation must never trust the request
 * Origin header and must not be anonymous.
 *
 * Runs in ENFORCED membership mode with the REAL HTTP routes:
 *  - anonymous generation is rejected (401);
 *  - customers without a membership are rejected (403);
 *  - a spoofed Origin cannot change the QR destination — targetUrl always
 *    starts with the configured CLIENT_URL origin;
 *  - cross-organization and out-of-branch generation is rejected (403);
 *  - legitimate org staff/admin generation still works;
 *  - invalid branding colors fall back instead of throwing.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const config = require('../src/config/environment');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let orgA;
let orgB;
let branchA1;
let branchA2;
let branchB;
let serviceA;
let serviceB;
let ownerA;
let ownerToken;
let staffA;
let staffToken;
let customerToken;

const trustedOrigin = new URL(config.CLIENT_URL || 'http://localhost:5173').origin;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.init(),
    OrganizationMembership.init(),
    BranchAssignment.init(),
  ]);

  orgA = await Organization.create({
    name: 'QR Tenant A', slug: 'qr-tenant-a', industryType: 'RETAIL',
    branding: { primaryColor: '#2563eb' },
  });
  orgB = await Organization.create({
    name: 'QR Tenant B', slug: 'qr-tenant-b', industryType: 'RETAIL',
    branding: { primaryColor: 'not-a-color' },
  });

  branchA1 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 1', code: 'QA1' });
  branchA2 = await Branch.create({ organizationId: orgA._id, name: 'A Branch 2', code: 'QA2' });
  branchB = await Branch.create({ organizationId: orgB._id, name: 'B Branch', code: 'QB1' });

  const deptA = await Department.create({ organizationId: orgA._id, branchId: branchA1._id, name: 'A Dept', code: 'QAD' });
  const deptB = await Department.create({ organizationId: orgB._id, branchId: branchB._id, name: 'B Dept', code: 'QBD' });

  serviceA = await Service.create({
    organizationId: orgA._id, branchId: branchA1._id, departmentId: deptA._id,
    name: 'A Service', prefix: 'QA',
  });
  serviceB = await Service.create({
    organizationId: orgB._id, branchId: branchB._id, departmentId: deptB._id,
    name: 'B Service', prefix: 'QB',
  });

  ownerA = await User.create({
    name: 'Owner A', email: 'qr.owner.a@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id,
  });
  await OrganizationMembership.create({
    userId: ownerA._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  ownerToken = await login('qr.owner.a@qa.com');

  const ownerB = await User.create({
    name: 'Owner B', email: 'qr.owner.b@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgB._id,
  });
  await OrganizationMembership.create({
    userId: ownerB._id, organizationId: orgB._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });

  const staff = await User.create({
    name: 'Staff A', email: 'qr.staff.a@qa.com', password: 'Password123!',
    role: ROLES.STAFF, organizationId: orgA._id,
  });
  const staffMembership = await OrganizationMembership.create({
    userId: staff._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMembership._id, organizationId: orgA._id, branchId: branchA1._id,
    serviceIds: [serviceA._id], status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: ownerA._id,
  });
  staffToken = await login('qr.staff.a@qa.com');

  await User.create({
    name: 'Customer', email: 'qr.customer@qa.com', password: 'Password123!',
    role: ROLES.CUSTOMER,
  });
  customerToken = await login('qr.customer@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-04: anonymous QR generation is rejected', async () => {
  const res = await request(app).get(`/api/qr/service/${serviceA._id}`);
  assert.equal(res.status, 401, JSON.stringify(res.body));

  const branchRes = await request(app).get(`/api/qr/branch/${branchA1._id}`);
  assert.equal(branchRes.status, 401, JSON.stringify(branchRes.body));
});

test('BUG-04: CUSTOMER without membership cannot generate QR codes', async () => {
  const res = await request(app)
    .get(`/api/qr/service/${serviceA._id}`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(res.status, 403, JSON.stringify(res.body));
});

test('BUG-04: spoofed Origin header cannot change the QR destination', async () => {
  const res = await request(app)
    .get(`/api/qr/service/${serviceA._id}`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('Origin', 'https://evil.example')
    .set('Referer', 'https://phishing.example/landing');

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(
    res.body.data.targetUrl.startsWith(`${trustedOrigin}/join/qr-tenant-a/`),
    `targetUrl must use the configured client origin, got ${res.body.data.targetUrl}`
  );
  assert.equal(res.body.data.targetUrl.includes('evil.example'), false);
  assert.equal(res.body.data.targetUrl.includes('phishing.example'), false);
  assert.ok(res.body.data.qrDataUrl.startsWith('data:image/png;base64,'));
});

test('BUG-04: branch QR also uses the configured origin only', async () => {
  const res = await request(app)
    .get(`/api/qr/branch/${branchA1._id}`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .set('Origin', 'https://evil.example');

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(
    res.body.data.targetUrl.startsWith(`${trustedOrigin}/org/qr-tenant-a/services`),
    `unexpected targetUrl ${res.body.data.targetUrl}`
  );
});

test('BUG-04: owner of another organization cannot generate this tenant QR', async () => {
  const res = await request(app)
    .get(`/api/qr/service/${serviceA._id}`)
    .set('Authorization', `Bearer ${await login('qr.owner.b@qa.com')}`);

  assert.equal(res.status, 403, JSON.stringify(res.body));
});

test('BUG-04: branch-scoped staff can generate QR for their assigned branch only', async () => {
  const allowed = await request(app)
    .get(`/api/qr/service/${serviceA._id}`)
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(allowed.status, 200, JSON.stringify(allowed.body));

  const deniedBranch = await request(app)
    .get(`/api/qr/branch/${branchA2._id}`)
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(deniedBranch.status, 403, JSON.stringify(deniedBranch.body));
});

test('BUG-04: malformed ids are rejected with 422, unknown ids with 404', async () => {
  const bad = await request(app)
    .get('/api/qr/service/not-an-object-id')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(bad.status, 422, JSON.stringify(bad.body));

  const missing = await request(app)
    .get(`/api/qr/service/${new mongoose.Types.ObjectId()}`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
});

test('BUG-04: invalid stored branding color falls back instead of throwing', async () => {
  const res = await request(app)
    .get(`/api/qr/service/${serviceB._id}`)
    .set('Authorization', `Bearer ${await login('qr.owner.b@qa.com')}`);

  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.qrDataUrl.startsWith('data:image/png;base64,'));
});
