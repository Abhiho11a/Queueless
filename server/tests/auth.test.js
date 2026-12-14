const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');
const app = require('../src/app');
const User = require('../src/models/User');

let stopTestDb;

// Setup test MongoDB (Mode 1: MongoMemoryServer by default; Mode 2: TEST_MONGODB_URI)
test.before(async () => {
  const { uri, stop } = await createTestDb();
  stopTestDb = stop;
  await mongoose.connect(uri);
});

// Cleanup after all tests
test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

// Clean users between tests
test.beforeEach(async () => {
  await User.deleteMany({});
});

// ─── Registration Tests ─────────────────────────────────────────

test('POST /api/auth/register - creates a new customer account', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'John Doe', email: 'john@example.com', password: 'secret123' });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.user.name, 'John Doe');
  assert.equal(res.body.data.user.email, 'john@example.com');
  assert.equal(res.body.data.user.role, 'CUSTOMER');
  assert.ok(res.body.data.token);
  // Password must not be returned
  assert.equal(res.body.data.user.password, undefined);
});

test('POST /api/auth/register - rejects duplicate email', async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'John', email: 'dup@example.com', password: 'secret123' });

  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Jane', email: 'dup@example.com', password: 'secret456' });

  assert.equal(res.status, 409);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/register - rejects missing fields', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: 'missing@example.com' });

  assert.equal(res.status, 422);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/register - prevents self-assigning Super Admin role', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Hacker', email: 'hack@example.com', password: 'secret123', role: 'SUPER_ADMIN' });

  // Super Admin is reserved; self-registration is rejected for security
  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/register - rejects self-registration as STAFF', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Fake Staff', email: 'fakestaff@example.com', password: 'secret123', role: 'STAFF' });

  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
  assert.equal(await User.findOne({ email: 'fakestaff@example.com' }), null);
});

test('POST /api/auth/register - rejects self-registration as ORGANIZATION_ADMIN', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Fake Admin',
      email: 'fakeadmin@example.com',
      password: 'secret123',
      role: 'ORGANIZATION_ADMIN',
    });

  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
  assert.equal(await User.findOne({ email: 'fakeadmin@example.com' }), null);
});

// ─── Login Tests ─────────────────────────────────────────────────

test('POST /api/auth/login - authenticates valid credentials', async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'Jane', email: 'jane@example.com', password: 'secret123' });

  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'jane@example.com', password: 'secret123' });

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(res.body.data.token);
  assert.equal(res.body.data.user.email, 'jane@example.com');
});

test('POST /api/auth/login - rejects wrong password', async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'Jane', email: 'jane2@example.com', password: 'secret123' });

  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'jane2@example.com', password: 'wrongpassword' });

  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/login - rejects nonexistent email', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'nobody@example.com', password: 'secret123' });

  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

// ─── Protected Route Tests ──────────────────────────────────────

test('GET /api/auth/me - returns user profile when authenticated', async () => {
  const regRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Alice', email: 'alice@example.com', password: 'secret123' });

  const token = regRes.body.data.token;

  const res = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.email, 'alice@example.com');
});

test('GET /api/auth/me - rejects request without token', async () => {
  const res = await request(app).get('/api/auth/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test('GET /api/auth/me - rejects invalid token', async () => {
  const res = await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer invalid.token.here');

  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/logout - revokes existing JWT sessions', async () => {
  const regRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Logout User', email: 'logout@example.com', password: 'secret123' });
  const token = regRes.body.data.token;

  const logoutRes = await request(app)
    .post('/api/auth/logout')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(logoutRes.status, 200);

  const meRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(meRes.status, 401);
  assert.match(meRes.body.message, /revoked/i);
});

// ─── Profile Update Tests ───────────────────────────────────────

test('PUT /api/auth/profile - updates name and phone', async () => {
  const regRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Bob', email: 'bob@example.com', password: 'secret123' });

  const token = regRes.body.data.token;

  const res = await request(app)
    .put('/api/auth/profile')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Robert', phone: '+14155552671' });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.name, 'Robert');
});

// ─── Super Admin Bootstrap & Activation Tests ───────────────────

test('bootstrapSuperAdmin - creates initial Super Admin with setup token', async () => {
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');

  const { admin, activationToken, expiresAt } = await bootstrapSuperAdmin({
    email: 'root@queueless.com',
    name: 'Platform Owner',
  });

  assert.equal(admin.email, 'root@queueless.com');
  assert.equal(admin.role, 'SUPER_ADMIN');
  assert.equal(admin.status, 'PENDING_SETUP');
  assert.ok(activationToken);
  assert.ok(expiresAt > new Date());

  // Verify the stored hash is NOT the raw token
  const dbUser = await User.findOne({ email: 'root@queueless.com' }).select('+setupTokenHash');
  assert.ok(dbUser.setupTokenHash);
  assert.notEqual(dbUser.setupTokenHash, activationToken);
});

test('bootstrapSuperAdmin - refuses to create a second Super Admin', async () => {
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');

  await bootstrapSuperAdmin({ email: 'first@queueless.com' });

  await assert.rejects(
    () => bootstrapSuperAdmin({ email: 'second@queueless.com' }),
    (err) => err.statusCode === 409
  );
});

test('POST /api/auth/super-admin/activate - activates account with valid token', async () => {
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');

  const { admin, activationToken } = await bootstrapSuperAdmin({
    email: 'root@queueless.com',
  });

  const res = await request(app)
    .post('/api/auth/super-admin/activate')
    .send({
      email: admin.email,
      token: activationToken,
      name: 'Platform Super Admin',
      password: 'SuperSecure123!',
    });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.status, 'ACTIVE');

  // Now can log in with the new password
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: admin.email, password: 'SuperSecure123!' });

  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.body.data.user.role, 'SUPER_ADMIN');
});

test('POST /api/auth/super-admin/activate - rejects wrong token', async () => {
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');
  const { admin } = await bootstrapSuperAdmin({ email: 'root@queueless.com' });

  const res = await request(app)
    .post('/api/auth/super-admin/activate')
    .send({
      email: admin.email,
      token: 'wrong-token-wrong-token-wrong-token-wrong-token',
      password: 'SuperSecure123!',
    });

  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test('POST /api/auth/super-admin/activate - token is single-use', async () => {
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');
  const { admin, activationToken } = await bootstrapSuperAdmin({ email: 'root@queueless.com' });

  const first = await request(app)
    .post('/api/auth/super-admin/activate')
    .send({ email: admin.email, token: activationToken, password: 'SuperSecure123!' });

  assert.equal(first.status, 200);

  const second = await request(app)
    .post('/api/auth/super-admin/activate')
    .send({ email: admin.email, token: activationToken, password: 'AnotherPass123!' });

  // Already active => cannot reactivate
  assert.equal(second.status, 400);
});

test('GET /api/auth/platform/stats - only accessible to Super Admin', async () => {
  // Regular customer cannot access
  const regRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Rick', email: 'rick@example.com', password: 'secret123' });

  const customerToken = regRes.body.data.token;

  const denied = await request(app)
    .get('/api/auth/platform/stats')
    .set('Authorization', `Bearer ${customerToken}`);

  assert.equal(denied.status, 403);

  // Super Admin can access
  const { bootstrapSuperAdmin } = require('../src/services/auth.service');
  const { admin, activationToken } = await bootstrapSuperAdmin({ email: 'root@queueless.com' });
  await request(app)
    .post('/api/auth/super-admin/activate')
    .send({ email: admin.email, token: activationToken, password: 'SuperSecure123!' });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: admin.email, password: 'SuperSecure123!' });

  const superToken = loginRes.body.data.token;

  const res = await request(app)
    .get('/api/auth/platform/stats')
    .set('Authorization', `Bearer ${superToken}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(typeof res.body.data.totalUsers === 'number');
});
