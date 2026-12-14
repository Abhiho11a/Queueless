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
const OrganizationMembership = require('../src/models/OrganizationMembership');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS } = require('../src/constants');

let stopTestDb;
let adminToken;
let org;
let branch;
let dept;
let service;

test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);

  // Setup test org and branch
  org = await Organization.create({
    name: 'Apollo Hospital',
    slug: 'apollo-hospital',
    industryType: 'HEALTHCARE',
  });

  branch = await Branch.create({
    organizationId: org._id,
    name: 'Central Branch',
    code: 'CENTRAL',
  });

  const admin = await User.create({
    name: 'Hospital Admin',
    email: 'admin@apollo.com',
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

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@apollo.com', password: 'password123' });
  adminToken = loginRes.body.data.token;
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('POST /api/hierarchy/departments - creates new department', async () => {
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      branchId: branch._id,
      name: 'Outpatient Department',
      code: 'OPD',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.code, 'OPD');
  dept = res.body.data;
  const persisted = await Department.findById(dept._id);
  assert.equal(String(persisted.organizationId), String(org._id));
  assert.equal(String(persisted.branchId), String(branch._id));
});

test('POST /api/hierarchy/departments - validates required fields and branch IDs', async () => {
  const missingName = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: branch._id, code: 'MISS' });
  assert.equal(missingName.status, 422);
  assert.ok(missingName.body.error.some((item) => item.field === 'name'));

  const missingCode = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: branch._id, name: 'Missing Code' });
  assert.equal(missingCode.status, 422);
  assert.ok(missingCode.body.error.some((item) => item.field === 'code'));

  const missingBranch = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Missing Branch', code: 'MB' });
  assert.equal(missingBranch.status, 422);
  assert.ok(missingBranch.body.error.some((item) => item.field === 'branchId'));

  const invalidBranchId = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: 'not-an-object-id', name: 'Invalid Branch', code: 'IB' });
  assert.equal(invalidBranchId.status, 422);
  assert.ok(invalidBranchId.body.error.some((item) => item.field === 'branchId'));

  const missingBranchRecord = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: new mongoose.Types.ObjectId(), name: 'Unknown Branch', code: 'UB' });
  assert.equal(missingBranchRecord.status, 404);
  assert.equal(missingBranchRecord.body.message, 'Branch not found in your organization');
});

test('POST /api/hierarchy/departments - rejects duplicate code in the same branch', async () => {
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: branch._id, name: 'Duplicate Department', code: 'OPD' });

  assert.equal(res.status, 409);
  assert.match(res.body.message, /already exists in this branch/);
});

test('POST /api/hierarchy/departments - rejects a branch owned by another organization', async () => {
  const otherOrg = await Organization.create({
    name: 'Other Hospital',
    slug: 'other-hospital',
    industryType: 'HEALTHCARE',
  });
  const otherBranch = await Branch.create({
    organizationId: otherOrg._id,
    name: 'Other Branch',
    code: 'OTHER',
  });
  const res = await request(app)
    .post('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ branchId: otherBranch._id, name: 'Foreign Department', code: 'FD' });

  assert.equal(res.status, 404);
  assert.equal(res.body.message, 'Branch not found in your organization');
});

test('POST /api/hierarchy/services - creates service with token prefix', async () => {
  const res = await request(app)
    .post('/api/hierarchy/services')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      branchId: branch._id,
      departmentId: dept._id,
      name: 'General Consultation',
      prefix: 'GEN',
      estimatedDurationMin: 15,
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.prefix, 'GEN');
  service = res.body.data;
});

test('POST /api/hierarchy/counters - creates organization-owned counters without any branch/department', async () => {
  const res = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Counter 1', category: 'General', description: 'Front desk' });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.name, 'Counter 1');
  assert.equal(res.body.data.category, 'General');
  // Simplified architecture: counters belong to the organization only.
  assert.equal(res.body.data.branchId || null, null);
  assert.equal(res.body.data.departmentId || null, null);

  // Regression: creating a SECOND counter in the same organization used to
  // fail with E11000 "A record with this branchId already exists" because of a
  // legacy unique index on { branchId, counterNumber } (both null here).
  const second = await request(app)
    .post('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Counter 2', category: 'Billing' });

  assert.equal(second.status, 201);
  assert.equal(second.body.data.name, 'Counter 2');
  assert.equal(second.body.data.branchId || null, null);

  const list = await request(app)
    .get('/api/hierarchy/counters')
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(list.status, 200);
  const created = list.body.data.filter((c) => ['Counter 1', 'Counter 2'].includes(c.name));
  assert.equal(created.length, 2);
});

test('GET /api/hierarchy/public/:orgId/services - public service discovery', async () => {
  const res = await request(app).get(`/api/hierarchy/public/${org._id}/services`);
  assert.equal(res.status, 200);
  assert.equal(Array.isArray(res.body.data), true);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].prefix, 'GEN');
});


