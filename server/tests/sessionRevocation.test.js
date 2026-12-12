/**
 * BUG-06 regression tests — password changes must revoke existing sessions.
 *
 * This codebase has no refresh tokens: revocation is the `sessionVersion`
 * (`sv`) claim checked by the HTTP auth middleware, the socket handshake,
 * and (now) workspace tokens. These tests prove:
 *  - a second device's token stops working immediately after a password
 *    change, as does the pre-change token on the changing device;
 *  - the token returned by change-password works (current device stays in);
 *  - the old password can no longer log in, the new one can;
 *  - a live socket authenticated with the old token is evicted;
 *  - a workspace token minted before the change is rejected afterwards.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: Client } = require('socket.io-client');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const { initSocket } = require('../src/config/socket');
const { stopPresenceCleanup } = require('../src/sockets/presenceSocket');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let httpServer;
let io;
let baseUrl;
const testClients = new Set();

let owner;
let orgA;

const login = async (email, password) => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res;
};

const me = (token) =>
  request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), OrganizationMembership.init()]);

  orgA = await Organization.create({ name: 'Revocation Org', slug: 'revoke-org', industryType: 'RETAIL' });
  owner = await User.create({
    name: 'Revocation Owner', email: 'revoke.owner@qa.com', password: 'InitialPass1!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id,
  });
  await OrganizationMembership.create({
    userId: owner._id, organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });

  httpServer = http.createServer((req, res) => res.end('ok'));
  io = initSocket(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
});

test.after(async () => {
  stopPresenceCleanup();
  for (const client of testClients) {
    try { client.disconnect(); } catch (_) {}
    try { client.io.disconnect(); } catch (_) {}
  }
  testClients.clear();
  if (io) {
    try { io.disconnectSockets(true); } catch (_) {}
    await new Promise((resolve) => {
      try { io.close(() => resolve()); } catch (_) { resolve(); }
    });
    io = null;
  }
  if (httpServer && httpServer.listening) {
    await new Promise((resolve) => httpServer.close(() => resolve()));
    httpServer = null;
  }
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-06: password change revokes other-device and pre-change tokens', async () => {
  await User.create({
    name: 'Plain User', email: 'revoke.plain@qa.com', password: 'InitialPass1!',
    role: ROLES.CUSTOMER,
  });

  const deviceA = await login('revoke.plain@qa.com', 'InitialPass1!');
  assert.equal(deviceA.status, 200);
  const tokenA = deviceA.body.data.token;

  const deviceB = await login('revoke.plain@qa.com', 'InitialPass1!');
  assert.equal(deviceB.status, 200);
  const tokenB = deviceB.body.data.token;

  assert.equal((await me(tokenA)).status, 200);
  assert.equal((await me(tokenB)).status, 200);

  const changed = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ currentPassword: 'InitialPass1!', newPassword: 'ChangedPass2!' });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const tokenC = changed.body.data.token;
  assert.ok(tokenC);

  // Other device (stolen-token scenario) and the pre-change token are dead.
  assert.equal((await me(tokenB)).status, 401);
  assert.equal((await me(tokenA)).status, 401);
  // The changing device was issued a fresh, working token.
  assert.equal((await me(tokenC)).status, 200);

  // Old password no longer authenticates; the new one does.
  assert.equal((await login('revoke.plain@qa.com', 'InitialPass1!')).status, 401);
  const relogin = await login('revoke.plain@qa.com', 'ChangedPass2!');
  assert.equal(relogin.status, 200);
});

test('BUG-06: live socket authenticated with the old token is evicted', async () => {
  const loginRes = await login('revoke.owner@qa.com', 'InitialPass1!');
  assert.equal(loginRes.status, 200, JSON.stringify(loginRes.body));
  const tokenOld = loginRes.body.data.token;

  const socket = new Client(baseUrl, {
    reconnection: false,
    timeout: 5000,
    auth: { token: tokenOld },
    transports: ['websocket'],
  });
  testClients.add(socket);
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });

  const revokedWait = new Promise((resolve) => {
    socket.once('session_revoked', resolve);
    setTimeout(() => resolve(null), 3000);
  });
  const disconnectWait = new Promise((resolve) => {
    socket.once('disconnect', resolve);
    setTimeout(() => resolve(null), 3000);
  });

  const changed = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${tokenOld}`)
    .send({ currentPassword: 'InitialPass1!', newPassword: 'OwnerChanged3!' });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));

  const revoked = await revokedWait;
  assert.ok(revoked, 'stale socket should be notified via session_revoked');
  const disconnectReason = await disconnectWait;
  assert.ok(disconnectReason !== null, 'stale socket should be disconnected');
});

test('BUG-06: workspace token minted before a password change is rejected after', async () => {
  const loginRes = await login('revoke.owner@qa.com', 'OwnerChanged3!');
  assert.equal(loginRes.status, 200, JSON.stringify(loginRes.body));
  const tokenCurrent = loginRes.body.data.token;

  const membership = await OrganizationMembership.findOne({ userId: owner._id });
  const wsRes = await request(app)
    .post('/api/me/workspace')
    .set('Authorization', `Bearer ${tokenCurrent}`)
    .send({ membershipId: String(membership._id) });
  assert.equal(wsRes.status, 200, JSON.stringify(wsRes.body));
  const workspaceBefore = wsRes.body.data.workspaceToken;
  assert.ok(workspaceBefore);

  const departmentsBefore = await request(app)
    .get('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${tokenCurrent}`)
    .set('x-workspace', workspaceBefore);
  assert.equal(departmentsBefore.status, 200, JSON.stringify(departmentsBefore.body));

  const changed = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${tokenCurrent}`)
    .send({ currentPassword: 'OwnerChanged3!', newPassword: 'OwnerChanged4!' });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const tokenAfter = changed.body.data.token;

  // The pre-change workspace token must not survive the password change.
  const departmentsStale = await request(app)
    .get('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${tokenAfter}`)
    .set('x-workspace', workspaceBefore);
  assert.equal(departmentsStale.status, 403, JSON.stringify(departmentsStale.body));

  // A freshly selected workspace works with the new session.
  const wsResAfter = await request(app)
    .post('/api/me/workspace')
    .set('Authorization', `Bearer ${tokenAfter}`)
    .send({ membershipId: String(membership._id) });
  assert.equal(wsResAfter.status, 200, JSON.stringify(wsResAfter.body));

  const departmentsAfter = await request(app)
    .get('/api/hierarchy/departments')
    .set('Authorization', `Bearer ${tokenAfter}`)
    .set('x-workspace', wsResAfter.body.data.workspaceToken);
  assert.equal(departmentsAfter.status, 200, JSON.stringify(departmentsAfter.body));
});
