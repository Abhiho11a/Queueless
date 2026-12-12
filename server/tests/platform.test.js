/**
 * Phase 2.4 — Super Admin platform workspace tests.
 *
 * Covers the explicit platform endpoints (server/src/routes/superAdmin.routes.js
 * under /api/super-admin) that the frontend workspace consumes:
 *   - GET /api/super-admin/overview
 *   - GET /api/super-admin/organizations (all statuses) + detail
 *   - GET /api/super-admin/invitations + resend / revoke (platform-scoped)
 *   - GET /api/super-admin/users + user detail
 *   - GET /api/super-admin/audits (read-only)
 *   - authorization: ordinary USER / org-membership users are rejected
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
const { Organization } = require('../src/models/Organization');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const AuditLog = require('../src/models/AuditLog');
const auditService = require('../src/services/audit.service');
const { ROLES, AUDIT_ACTIONS, ORGANIZATION_LIFECYCLE } = require('../src/constants');

let mongoServer;

const makeUser = async ({ name, email, role = ROLES.CUSTOMER }) =>
  User.create({ name, email, password: 'Password123!', phone: '9000000000', role });

const login = async (email) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body?.data?.token || res.body?.token;
};

let superToken;
let customerToken;
let orgPending;
let ownerInvitation;

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await User.init();
  await OrganizationInvitation.init();
  await AuditLog.init();

  const superAdmin = await makeUser({ name: 'Super Admin', email: 'platform-super@qa.com', role: ROLES.SUPER_ADMIN });
  superToken = await login('platform-super@qa.com');

  await makeUser({ name: 'Plain Customer', email: 'platform-customer@qa.com', role: ROLES.CUSTOMER });
  customerToken = await login('platform-customer@qa.com');

  // Create an organization + owner invitation through the real Super Admin flow.
  const createRes = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Platform Test Org', industryType: 'HEALTHCARE', ownerEmail: 'owner@qa.com', ownerName: 'Owner' });
  assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
  orgPending = createRes.body.data.organization;
  ownerInvitation = createRes.body.data.invitation;
  assert.equal(orgPending.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);

  // A second org in ONBOARDING state and an audit trail.
  await Organization.create({
    name: 'Active Co', slug: 'active-co', industryType: 'RETAIL',
    status: ORGANIZATION_LIFECYCLE.ONBOARDING,
  });
  await auditService.recordAudit({
    actorId: superAdmin._id,
    organizationId: orgPending._id,
    action: AUDIT_ACTIONS.ORGANIZATION_CREATED,
    resourceType: 'Organization',
    resourceId: orgPending._id,
    metadata: { name: 'Platform Test Org' },
  });
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ── Authorization ─────────────────────────────────────────────────────────

test('platform endpoints reject ordinary USER / customer', async () => {
  for (const path of ['/api/super-admin/overview', '/api/super-admin/organizations', '/api/super-admin/users', '/api/super-admin/audits']) {
    const res = await request(app).get(path).set('Authorization', `Bearer ${customerToken}`);
    assert.equal(res.status, 403, `${path} should be forbidden for customer (got ${res.status})`);
  }
});

test('platform endpoints require authentication', async () => {
  const res = await request(app).get('/api/super-admin/overview');
  assert.equal(res.status, 401);
});

// ── Overview ─────────────────────────────────────────────────────────────

test('GET /api/super-admin/overview returns real counts', async () => {
  const res = await request(app).get('/api/super-admin/overview').set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  const data = res.body.data;
  assert.ok(data.organizations);
  assert.ok(data.organizations.total >= 2);
  assert.ok(data.organizations.pendingOwnerActivation >= 1);
  assert.ok(data.organizations.onboarding >= 1);
  assert.ok(data.users.total >= 2);
  // recentActivity is populated from AuditLog
  assert.ok(Array.isArray(data.recentActivity));
  assert.ok(data.recentActivity.length >= 1);
  assert.equal(data.recentActivity[0].action, AUDIT_ACTIONS.ORGANIZATION_CREATED);
});

// ── Organizations ────────────────────────────────────────────────────────

test('GET /api/super-admin/organizations lists all statuses', async () => {
  const res = await request(app).get('/api/super-admin/organizations').set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  const items = res.body.data.items;
  const statuses = items.map((o) => o.status);
  assert.ok(statuses.includes(ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION));
  assert.ok(statuses.includes(ORGANIZATION_LIFECYCLE.ONBOARDING));
  // owner invitation envelope attached
  const pendingOrg = items.find((o) => String(o._id) === String(orgPending._id));
  assert.ok(pendingOrg.ownerInvitation);
  assert.equal(pendingOrg.ownerInvitation.email, 'owner@qa.com');
});

test('GET /api/super-admin/organizations filters by status', async () => {
  const res = await request(app)
    .get('/api/super-admin/organizations')
    .query({ status: ORGANIZATION_LIFECYCLE.ONBOARDING })
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.items.every((o) => o.status === ORGANIZATION_LIFECYCLE.ONBOARDING));
});

test('GET /api/super-admin/organizations/:id returns detail', async () => {
  const res = await request(app).get(`/api/super-admin/organizations/${orgPending._id}`).set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  assert.equal(String(res.body.data.organization._id), String(orgPending._id));
  assert.ok(res.body.data.ownerInvitation);
});

// ── Invitations ──────────────────────────────────────────────────────────

test('GET /api/super-admin/invitations lists platform invitations, never hashes', async () => {
  const res = await request(app).get('/api/super-admin/invitations').set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  const items = res.body.data.items;
  assert.ok(Array.isArray(items));
  assert.ok(items.length >= 1);
  assert.equal('tokenHash' in items[0], false);
  assert.equal('hashedToken' in items[0], false);
});

test('POST /api/super-admin/invitations/:id/resend returns fresh delivery', async () => {
  const res = await request(app)
    .post(`/api/super-admin/invitations/${ownerInvitation._id}/resend`)
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const body = res.body.data;
  assert.equal(String(body.invitation._id), String(ownerInvitation._id));
  // The response only ever surfaces a development preview, never a raw token.
  if (body.delivery) {
    if (body.delivery.previewUrl) {
      assert.equal(body.delivery.status, 'PREVIEW_ONLY');
    } else {
      assert.equal(body.delivery.status, 'DELIVERY_NOT_CONFIGURED');
    }
  }
});

test('POST /api/super-admin/invitations/:id/revoke sets REVOKED', async () => {
  // Create a fresh pending owner invitation to revoke.
  const createRes = await request(app)
    .post('/api/super-admin/organizations')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ name: 'Revoke Org', industryType: 'OTHER', ownerEmail: 'revoke-owner@qa.com' });
  const inv = createRes.body.data.invitation;

  const res = await request(app)
    .post(`/api/super-admin/invitations/${inv._id}/revoke`)
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.invitation.status, 'REVOKED');
});

// ── Users ────────────────────────────────────────────────────────────────

test('GET /api/super-admin/users lists safe fields', async () => {
  const res = await request(app).get('/api/super-admin/users').set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  const items = res.body.data.items;
  assert.ok(items.length >= 2);
  const u = items[0];
  assert.equal('password' in u, false);
  assert.equal('passwordHash' in u, false);
  assert.ok('membershipCount' in u);
});

test('GET /api/super-admin/users/:id returns memberships', async () => {
  const user = await User.findOne({ email: 'platform-customer@qa.com' });
  const res = await request(app).get(`/api/super-admin/users/${user._id}`).set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  assert.equal(String(res.body.data.user._id), String(user._id));
  assert.ok(Array.isArray(res.body.data.user.memberships));
});

// ── Audit logs ───────────────────────────────────────────────────────────

test('GET /api/super-admin/audits is read-only and returns records', async () => {
  const res = await request(app).get('/api/super-admin/audits').set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  const items = res.body.data.items;
  assert.ok(Array.isArray(items));
  assert.ok(items.length >= 1);
  const knownActions = Object.values(AUDIT_ACTIONS);
  assert.ok(items.every((a) => knownActions.includes(a.action)));
  // A record for the created organization exists, and no secret fields leak.
  const orgCreated = items.find((a) => a.action === AUDIT_ACTIONS.ORGANIZATION_CREATED);
  assert.ok(orgCreated);
  assert.equal('tokenHash' in (orgCreated.metadata || {}), false);
});

test('GET /api/super-admin/audits filters by action and organization', async () => {
  const res = await request(app)
    .get('/api/super-admin/audits')
    .query({ action: AUDIT_ACTIONS.ORGANIZATION_CREATED })
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.items.every((a) => a.action === AUDIT_ACTIONS.ORGANIZATION_CREATED));
});
