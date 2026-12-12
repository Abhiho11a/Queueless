/**
 * Phase 4.2 regression tests — BUG-03 (socket PII broadcast) and BUG-05
 * (malformed socket payloads).
 *
 * Drives a REAL http server + initSocket() with real socket.io-client
 * connections:
 *  - an anonymous client in the public service room receives only the
 *    minimal public DTO (never name/phone/email/notes/trackTokenHash);
 *  - the ticket owner in the private ticket room receives the operational
 *    DTO;
 *  - null / string / array / numeric presence and room payloads are
 *    rejected gracefully and the server keeps serving valid traffic.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: Client } = require('socket.io-client');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const Queue = require('../src/models/Queue');
const { QueueEntry } = require('../src/models/QueueEntry');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { initSocket } = require('../src/config/socket');
const { stopPresenceCleanup } = require('../src/sockets/presenceSocket');
const {
  emitTokenCalled,
  emitTicketUpdated,
  toPublicQueueEntry,
  toPrivateQueueEntry,
} = require('../src/sockets/queueEvents');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

const SECRET_NAME = 'Alice Secretname';
const SECRET_PHONE = '+91-98765-43210';
const SECRET_EMAIL = 'alice.secret@example.com';
const SECRET_NOTES = 'private medical note xyz';

let mongoServer;
let httpServer;
let io;
let baseUrl;
const testClients = new Set();

let orgA;
let branchA;
let serviceA;
let counterA;
let entry;
let customer;
let customerToken;

const connectClient = (token = null) =>
  new Promise((resolve, reject) => {
    const socket = new Client(baseUrl, {
      reconnection: false,
      timeout: 5000,
      auth: token ? { token } : {},
      transports: ['websocket'],
    });
    testClients.add(socket);
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });

const waitForEvent = (socket, event, timeoutMs = 3000) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      resolve(null);
    }, timeoutMs);
    const onEvent = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });

const joinRoom = (socket, room) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout waiting for room_joined/room_error')), 5000);
    socket.once('room_joined', (data) => { clearTimeout(to); resolve({ ok: true, data }); });
    socket.once('room_error', (err) => { clearTimeout(to); resolve({ ok: false, error: err }); });
    socket.emit('join_room', room);
  });

const assertNoPii = (payload, label) => {
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes(SECRET_NAME), false, `${label} leaked customerName`);
  assert.equal(serialized.includes(SECRET_PHONE), false, `${label} leaked customerPhone`);
  assert.equal(serialized.includes(SECRET_EMAIL), false, `${label} leaked customerEmail`);
  assert.equal(serialized.includes(SECRET_NOTES), false, `${label} leaked notes`);
  assert.equal(serialized.includes('trackTokenHash'), false, `${label} leaked trackTokenHash`);
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.init(),
    OrganizationMembership.init(),
    BranchAssignment.init(),
    Service.init(),
    Counter.init(),
    Branch.init(),
    Department.init(),
    Queue.init(),
    QueueEntry.init(),
  ]);

  orgA = await Organization.create({ name: 'Socket Org', slug: 'socket-org', industryType: 'HEALTHCARE' });
  branchA = await Branch.create({ organizationId: orgA._id, name: 'Main Branch', code: 'SB1' });
  const dept = await Department.create({ organizationId: orgA._id, branchId: branchA._id, name: 'Consult', code: 'SC' });
  serviceA = await Service.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: dept._id,
    name: 'Consultation', prefix: 'GEN',
  });
  counterA = await Counter.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: dept._id,
    counterNumber: 'C7', supportedServiceIds: [serviceA._id],
  });
  const queue = await Queue.create({
    organizationId: orgA._id, branchId: branchA._id, serviceId: serviceA._id,
    date: new Date().toISOString().split('T')[0],
  });

  customer = await User.create({
    name: 'Real Customer', email: 'socket.customer@qa.com', password: 'Password123!',
    role: ROLES.CUSTOMER,
  });
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'socket.customer@qa.com', password: 'Password123!' });
  assert.equal(loginRes.status, 200);
  customerToken = loginRes.body.data.token;

  entry = await QueueEntry.create({
    organizationId: orgA._id,
    branchId: branchA._id,
    serviceId: serviceA._id,
    queueId: queue._id,
    customerId: customer._id,
    customerName: SECRET_NAME,
    customerPhone: SECRET_PHONE,
    customerEmail: SECRET_EMAIL,
    notes: SECRET_NOTES,
    tokenNumber: 'GEN-42',
    sequenceNumber: 42,
    date: queue.date,
    status: 'CALLED',
    assignedCounterId: counterA._id,
    trackTokenHash: 'deadbeefcafe'.repeat(4),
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

test('BUG-03 unit: public DTO excludes all customer PII and token hashes', () => {
  const plain = entry.toObject();
  const publicDto = toPublicQueueEntry(plain);
  assertNoPii(publicDto, 'toPublicQueueEntry');
  assert.equal(publicDto.tokenNumber, 'GEN-42');
  assert.equal(publicDto.status, 'CALLED');
  assert.equal(publicDto.customerName, undefined);
  assert.equal(publicDto.customerPhone, undefined);
  assert.equal(publicDto.customerEmail, undefined);
  assert.equal(publicDto.notes, undefined);
  assert.equal(publicDto.customerId, undefined);

  const privateDto = toPrivateQueueEntry(plain);
  assert.equal(privateDto.customerName, SECRET_NAME);
  assert.equal(JSON.stringify(privateDto).includes('trackTokenHash'), false);
});

test('BUG-03: anonymous public room receives minimal DTO only', async () => {
  const anon = await connectClient();
  const joined = await joinRoom(anon, `service:${serviceA._id}`);
  assert.equal(joined.ok, true, JSON.stringify(joined));

  const receivedToken = waitForEvent(anon, 'queue:token_called');
  await emitTokenCalled(serviceA._id, entry, counterA);
  const tokenPayload = await receivedToken;
  assert.ok(tokenPayload, 'anonymous client should receive token_called');
  assertNoPii(tokenPayload, 'queue:token_called');
  assert.equal(tokenPayload.entry.tokenNumber, 'GEN-42');
  assert.equal(tokenPayload.entry.status, 'CALLED');
  assert.equal(tokenPayload.counter.counterNumber, 'C7');
  assert.equal(tokenPayload.counter.currentStaffId, undefined);

  const receivedUpdate = waitForEvent(anon, 'queue:ticket_updated');
  await emitTicketUpdated(entry._id, entry);
  const updatePayload = await receivedUpdate;
  assert.ok(updatePayload, 'anonymous client should receive ticket_updated');
  assertNoPii(updatePayload, 'queue:ticket_updated');
  assert.equal(updatePayload.entry.status, 'CALLED');
});

test('BUG-03: ticket owner private room receives the operational DTO', async () => {
  const owner = await connectClient(customerToken);
  const joined = await joinRoom(owner, `ticket:${entry._id}`);
  assert.equal(joined.ok, true, JSON.stringify(joined));

  const received = waitForEvent(owner, 'ticket:called');
  await emitTokenCalled(serviceA._id, entry, counterA);
  const payload = await received;
  assert.ok(payload, 'owner should receive ticket:called');
  assert.equal(payload.entry.customerName, SECRET_NAME);
  assert.equal(payload.entry.customerPhone, SECRET_PHONE);
  assert.equal(JSON.stringify(payload).includes('trackTokenHash'), false);
});

test('BUG-05: malformed presence payloads are rejected, server stays alive', async () => {
  const client = await connectClient();

  for (const bad of [null, 'string-payload', 42, ['array'], { serviceId: 123 }, { serviceId: '' }, {}]) {
    const errorWait = waitForEvent(client, 'service:viewer:error', 1500);
    client.emit('service:viewer:join', bad);
    const err = await errorWait;
    assert.ok(err, `expected service:viewer:error for payload ${JSON.stringify(bad)}`);
  }

  // leave + heartbeat with hostile shapes must be silent no-ops, not crashes.
  client.emit('service:viewer:leave', null);
  client.emit('service:viewer:leave', 'garbage');
  client.emit('service:viewer:heartbeat', null);
  client.emit('service:viewer:heartbeat', { serviceId: { evil: true } });
  await new Promise((resolve) => setTimeout(resolve, 300));

  // A subsequent valid join still works — the process survived.
  const countWait = waitForEvent(client, 'service:viewer-count', 3000);
  client.emit('service:viewer:join', { serviceId: String(serviceA._id), tabId: 'tab-1' });
  const countPayload = await countWait;
  assert.ok(countPayload, 'valid presence join should succeed after malformed payloads');
  assert.equal(countPayload.viewerCount >= 1, true);
});

test('BUG-05: malformed join_room payloads are rejected, server stays alive', async () => {
  const client = await connectClient();

  for (const bad of [null, 42, ['service:x'], { room: 'service:x' }, '']) {
    const joined = await joinRoom(client, bad);
    assert.equal(joined.ok, false, `expected room_error for ${JSON.stringify(bad)}`);
  }

  // leave_room with hostile shapes is a no-op; a valid join still works after.
  client.emit('leave_room', null);
  client.emit('leave_room', 123);
  const joined = await joinRoom(client, `service:${serviceA._id}`);
  assert.equal(joined.ok, true, JSON.stringify(joined));
});
