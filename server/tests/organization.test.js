const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const { ROLES } = require('../src/constants');

let mongoServer;
let adminToken;
let adminUser;
let otherAdminToken;
let otherOrg;

test.before(async () => {
  mongoServer = new MongoMemoryReplSet({ replSet: { count: 1 } });
  await mongoServer.start();
  await mongoose.connect(mongoServer.getUri(), { directConnection: true, serverSelectionTimeoutMS: 30000 });

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const status = await mongoose.connection.db.admin().command({ isMaster: 1 });
      if (status.ismaster) return;
    } catch {
      // The replica set is still electing its primary.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('MongoDB replica set did not elect a primary');
});

test.after(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

test('POST /api/organizations - registers new tenant and creates default main branch', async () => {
  // Create an org admin user
  adminUser = await User.create({
    name: 'Org Admin',
    email: 'admin@hospital.com',
    password: 'password123',
    role: ROLES.ORGANIZATION_ADMIN,
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@hospital.com', password: 'password123' });
  adminToken = loginRes.body.data.token;

  const res = await request(app)
    .post('/api/organizations')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'CityCare General Hospital',
      industryType: 'HEALTHCARE',
      branding: { primaryColor: '#0284c7' },
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.organization.name, 'CityCare General Hospital');
  assert.equal(res.body.data.organization.slug, 'citycare-general-hospital');

  // Verify automatic main branch creation
  const branches = await Branch.find({ organizationId: res.body.data.organization._id });
  assert.equal(branches.length, 1);
  assert.equal(branches[0].code, 'MAIN');
});

test('GET /api/organizations - returns active organizations list for public discovery', async () => {
  const res = await request(app).get('/api/organizations');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(Array.isArray(res.body.data.items), true);
  assert.equal(res.body.data.items.length >= 1, true);
});

test('GET /api/organizations/slug/:slug - returns org profile & active branches', async () => {
  const res = await request(app).get('/api/organizations/slug/citycare-general-hospital');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.organization.name, 'CityCare General Hospital');
  assert.equal(res.body.data.branches.length, 1);
});

test('PUT /api/organizations/:id - blocks cross-tenant update attempts', async () => {
  // Create another tenant and another admin
  otherOrg = await Organization.create({
    name: 'Rival Bank',
    slug: 'rival-bank',
    industryType: 'BANKING',
  });

  const otherUser = await User.create({
    name: 'Other Admin',
    email: 'other@bank.com',
    password: 'password123',
    role: ROLES.ORGANIZATION_ADMIN,
    organizationId: otherOrg._id,
  });

  const otherLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'other@bank.com', password: 'password123' });
  otherToken = otherLogin.body.data.token;

  // Fetch the first org ID
  const firstOrg = await Organization.findOne({ slug: 'citycare-general-hospital' });

  // Other admin tries to modify first org
  const res = await request(app)
    .put(`/api/organizations/${firstOrg._id}`)
    .set('Authorization', `Bearer ${otherToken}`)
    .send({ name: 'Hacked Hospital Name' });

  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
});

test('POST /api/organizations/:id/branches - creates new branch for org', async () => {
  const firstOrg = await Organization.findOne({ slug: 'citycare-general-hospital' });
  // Update adminUser's organizationId
  adminUser.organizationId = firstOrg._id;
  await adminUser.save();

  // Re-login to get updated token with organizationId claim
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@hospital.com', password: 'password123' });
  adminToken = loginRes.body.data.token;

  const res = await request(app)
    .post(`/api/organizations/${firstOrg._id}/branches`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Pediatric Specialty Center',
      code: 'PED',
      phone: '+1-555-0199',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.code, 'PED');

  const allBranches = await Branch.find({ organizationId: firstOrg._id });
  assert.equal(allBranches.length, 2);
});
