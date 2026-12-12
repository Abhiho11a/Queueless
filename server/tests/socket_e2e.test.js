/**
 * Phase 2.7 — Live two-client Socket.IO E2E.
 *
 * Closes the gap in the original suites, which exercised room authorization by
 * calling the shared `canJoinRoom` helper directly (no real sockets). Here we:
 *   - start a REAL http server + initSocket() (production socket config);
 *   - connect TWO real socket.io-client clients to it;
 *   - verify public viewer presence (count up/down, stale purge);
 *   - verify private-room joins through the actual join path (authorized
 *     allowed, cross-tenant / cross-branch / invalid IDs rejected);
 *   - verify membership revocation removes private-room access while connected.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: Client } = require('socket.io-client');
const config = require('../src/config/environment');
const User = require('../src/models/User');
const { startSocketAccessSweep, stopSocketAccessSweep } = require('../src/services/socketAccess.service');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { initSocket } = require('../src/config/socket');
const { stopPresenceCleanup } = require('../src/sockets/presenceSocket');
const { emitAppointmentEvent } = require('../src/sockets/appointmentEvents');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../src/constants');

let mongoServer;
let httpServer;
let io;
let baseUrl;
const testClients = new Set();

let orgA;
let orgB;
let branchA;
let branchB;
let branchOrgB;
let deptA;
let serviceA;
let counterA;
let counterB;
let staff;
let staffToken;
let branchBStaff;
let branchBStaffToken;
let owner;
let customer;
let ticketEntryId;

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role, organizationId: user.organizationId || null }, config.JWT_SECRET, {
    expiresIn: '1h',
  });

const makeUser = async ({ name, email, role, organizationId = null }) =>
  User.create({ name, email, password: 'Password123!', phone: '9000000000', role, organizationId });

const trackClient = (socket) => {
  testClients.add(socket);
  return socket;
};

const connectClient = (token = null) =>
  new Promise((resolve, reject) => {
    const socket = trackClient(Client(baseUrl, {
      reconnection: false,
      timeout: 5000,
      auth: token ? { token } : {},
      transports: ['websocket'],
    }));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });

const emitEvent = (socket, event, payload) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), 5000);
    socket.once(event, (data) => { clearTimeout(to); resolve(data); });
    socket.emit(event, payload);
  });

// Join a private room via the REAL join_room handler and resolve with the real
// room_joined success payload or the room_error rejection payload.
const joinRoom = (socket, room) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout waiting for room_joined/room_error')), 5000);
    socket.once('room_joined', (data) => { clearTimeout(to); resolve({ ok: true, data }); });
    socket.once('room_error', (err) => { clearTimeout(to); resolve({ ok: false, error: err }); });
    socket.emit('join_room', room);
  });

// The server acknowledges viewer joins with a service:viewer-count broadcast.
// The broadcast goes to everyone in the viewers room, so a joining client must
// attach its listener before emitting to be guaranteed to receive the ack.
const joinViewer = (socket, payload) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout waiting for viewer-count')), 5000);
    socket.once('service:viewer-count', (data) => { clearTimeout(to); resolve(data); });
    socket.emit('service:viewer:join', payload);
  });

// Wait until `socket` receives a viewer-count broadcast equal to `expected`.
// This is robust to socket delivery ordering: the "count 2" broadcast that
// follows a second client joining may still be in flight when we start
// listening, so we ignore intermediate counts and resolve only once the
// expected value actually arrives.
const waitForViewerCount = (socket, expected, timeoutMs = 5000) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => {
      socket.off('service:viewer-count', onCount);
      reject(new Error(`timeout waiting for viewer-count=${expected}`));
    }, timeoutMs);
    const onCount = (data) => {
      if (data.viewerCount === expected) {
        clearTimeout(to);
        socket.off('service:viewer-count', onCount);
        resolve(data.viewerCount);
      }
    };
    socket.on('service:viewer-count', onCount);
  });

const waitForEvent = (socket, event, timeoutMs) =>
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

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Organization.init(), OrganizationMembership.init(), BranchAssignment.init(), Service.init(), Counter.init(), Branch.init(), Department.init()]);

  orgA = await Organization.create({ name: 'Org A Hospital', slug: 'org-a', industryType: 'HEALTHCARE' });
  orgB = await Organization.create({ name: 'Org B Clinic', slug: 'org-b', industryType: 'HEALTHCARE' });
  branchA = await Branch.create({ organizationId: orgA._id, name: 'Branch A', code: 'BA' });
  branchB = await Branch.create({ organizationId: orgA._id, name: 'Branch B', code: 'BB' });
  branchOrgB = await Branch.create({ organizationId: orgB._id, name: 'Org B Branch', code: 'OBB' });
  deptA = await Department.create({ organizationId: orgA._id, branchId: branchA._id, name: 'Consultation', code: 'CONS' });
  serviceA = await Service.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
    name: 'General Consultation', prefix: 'GEN', estimatedDurationMin: 10, bufferTimeMin: 5,
  });
  counterA = await Counter.create({
    organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
    name: 'Counter A', counterNumber: 'C1', supportedServiceIds: [serviceA._id],
  });
  counterB = await Counter.create({
    organizationId: orgA._id, branchId: branchB._id, departmentId: deptA._id,
    name: 'Counter B', counterNumber: 'C2', supportedServiceIds: [serviceA._id],
  });
  const counterOrgB = await Counter.create({
    organizationId: orgB._id, branchId: branchOrgB._id, departmentId: deptA._id,
    counterNumber: 'C9', supportedServiceIds: [serviceA._id],
  });

  owner = await makeUser({ name: 'Owner', email: 'socket.owner@qa.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });
  const ownerMembership = await OrganizationMembership.create({
    userId: owner._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: MEMBERSHIP_STATUS.ACTIVE,
  });

  staff = await makeUser({ name: 'Staff', email: 'socket.staff@qa.com', role: ROLES.STAFF, organizationId: orgA._id });
  staffToken = signToken(staff);
  const staffMembership = await OrganizationMembership.create({
    userId: staff._id, organizationId: orgA._id, role: MEMBERSHIP_ROLES.STAFF, status: MEMBERSHIP_STATUS.ACTIVE,
  });
  const staffAssignment = await BranchAssignment.create({
    membershipId: staffMembership._id, organizationId: orgA._id, branchId: branchA._id,
    serviceIds: [serviceA._id], counterIds: [counterA._id],
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedBy: owner._id,
  });

  branchBStaff = await makeUser({
    name: 'Branch B Staff',
    email: 'socket.branch-b-staff@qa.com',
    role: ROLES.STAFF,
    organizationId: orgA._id,
  });
  branchBStaffToken = signToken(branchBStaff);
  const branchBMembership = await OrganizationMembership.create({
    userId: branchBStaff._id,
    organizationId: orgA._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: branchBMembership._id,
    organizationId: orgA._id,
    branchId: branchB._id,
    status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
    assignedBy: owner._id,
  });

  customer = await makeUser({ name: 'Customer', email: 'socket.customer@qa.com', role: ROLES.CUSTOMER });

  httpServer = http.createServer((req, res) => res.end('ok'));
  io = initSocket(httpServer);
  await new Promise((r) => httpServer.listen(0, r));
  const port = httpServer.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  // Keep references for later tests
  global.__socketFixture = { customer, staffAssignment, staffMembership, ownerMembership, counterOrgB };
});

test.after(async () => {
  const errors = [];
  const attemptCleanup = async (cleanup) => {
    try {
      await cleanup();
    } catch (error) {
      errors.push(error);
    }
  };

  await attemptCleanup(stopSocketAccessSweep);
  await attemptCleanup(stopPresenceCleanup);

  if (io) {
    const socketServer = io;
    io = null;
    for (const client of testClients) {
      await attemptCleanup(() => client.disconnect());
      await attemptCleanup(() => client.io.disconnect());
    }
    testClients.clear();
    await attemptCleanup(() => socketServer.disconnectSockets(true));
    await attemptCleanup(() => new Promise((resolve, reject) => {
      socketServer.close((error) => {
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
        else resolve();
      });
    }));
  }

  if (httpServer) {
    const server = httpServer;
    httpServer = null;
    if (server.listening) {
      await attemptCleanup(() => new Promise((resolve, reject) => {
        server.close((error) => {
          if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
          else resolve();
        });
      }));
    }
  }

  await attemptCleanup(() => mongoose.disconnect());

  if (mongoServer) {
    const serverToStop = mongoServer;
    mongoServer = null;
    await attemptCleanup(() => serverToStop.stop());
  }

  global.__socketFixture = null;
  if (errors.length) {
    throw new AggregateError(errors, 'One or more Socket.IO test resources failed to close');
  }
});

test('appointment events reach the assigned branch but not another branch in the organization', async () => {
  const branchAClient = await connectClient(staffToken);
  const branchBClient = await connectClient(branchBStaffToken);

  assert.equal((await joinRoom(branchAClient, `branch:${branchA._id}`)).ok, true);
  assert.equal((await joinRoom(branchBClient, `branch:${branchB._id}`)).ok, true);
  assert.equal((await joinRoom(branchAClient, `org:${orgA._id}`)).ok, true);
  assert.equal((await joinRoom(branchBClient, `org:${orgA._id}`)).ok, true);

  const authorizedEvent = waitForEvent(branchAClient, 'appointment:booked', 1000);
  const unauthorizedEvent = waitForEvent(branchBClient, 'appointment:booked', 250);
  emitAppointmentEvent({
    _id: new mongoose.Types.ObjectId(),
    customerId: customer._id,
    organizationId: orgA._id,
    branchId: branchA._id,
    serviceId: serviceA._id,
    appointmentDate: '2026-12-01',
    timeSlot: { startTime: '10:00', endTime: '10:10' },
    status: 'BOOKED',
  }, 'booked');

  const payload = await authorizedEvent;
  assert.equal(payload.branchId, String(branchA._id));
  assert.equal(await unauthorizedEvent, null);
});

test('public viewer presence: two clients join a service room; count tracks up/down', async () => {
  const s1 = await connectClient();
  const s2 = await connectClient();

  const c1 = await joinViewer(s1, { serviceId: serviceA._id.toString(), tabId: 't1' });
  assert.equal(c1.viewerCount, 1);

  const c2 = await joinViewer(s2, { serviceId: serviceA._id.toString(), tabId: 't2' });
  assert.equal(c2.viewerCount, 2);

  // One explicit leave -> count returns to 1, broadcast to the remaining viewer (s1).
  s2.emit('service:viewer:leave', { serviceId: serviceA._id.toString() });
  assert.equal(await waitForViewerCount(s1, 1), 1);

  // Viewer count is distinct from queue-entry/waiting count
  const waiting = require('../src/services/presence.service').getActiveWaitingCount;
  assert.equal(await waiting(serviceA._id.toString()), 0);

  s1.disconnect();
  s2.disconnect();
});

test('public viewer count decrements on disconnect', async () => {
  const s1 = await connectClient();
  const s2 = await connectClient();
  await joinViewer(s1, { serviceId: serviceA._id.toString(), tabId: 't1' });
  await joinViewer(s2, { serviceId: serviceA._id.toString(), tabId: 't2' });

  // Disconnect cleanup broadcasts the updated count to the remaining viewer (s1).
  s2.disconnect();
  assert.equal(await waitForViewerCount(s1, 1), 1);
  s1.disconnect();
});

test('stale cleanup purges inactive viewer sessions', async () => {
  const s1 = await connectClient();
  await joinViewer(s1, { serviceId: serviceA._id.toString(), tabId: 't-stale' });
  const purged = require('../src/services/presence.service').cleanStaleViewers(-1);
  assert.equal(purged.length, 1);
  assert.equal(purged[0].viewerCount, 0);
  s1.disconnect();
});

test('private rooms: authorized staff joins own counter room via real join path', async () => {
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, `counter:${counterA._id}`);
  assert.equal(res.ok, true);
  assert.equal(res.data.room, `counter:${counterA._id}`);
  s.disconnect();
});

test('private rooms: unassigned counter join is rejected', async () => {
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, `counter:${counterB._id}`);
  assert.equal(res.ok, false);
  assert.match(res.error.message, /not authorized/i);
  s.disconnect();
});

test('private rooms: cross-tenant counter join is rejected', async () => {
  const fixture = global.__socketFixture;
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, `counter:${fixture.counterOrgB._id}`);
  assert.equal(res.ok, false);
  assert.match(res.error.message, /not authorized/i);
  s.disconnect();
});

test('private rooms: cross-branch join is rejected for staff', async () => {
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, `branch:${branchB._id}`);
  assert.equal(res.ok, false);
  assert.match(res.error.message, /not authorized/i);
  s.disconnect();
});

test('private rooms: cross-tenant branch join is rejected for staff', async () => {
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, `branch:${branchOrgB._id}`);
  assert.equal(res.ok, false);
  assert.match(res.error.message, /not authorized/i);
  s.disconnect();
});

test('private rooms: invalid resource ID is safely rejected (no crash)', async () => {
  const s = await connectClient(staffToken);
  const res = await joinRoom(s, 'counter:not-an-objectid');
  assert.equal(res.ok, false);
  assert.match(res.error.message, /not authorized/i);
  s.disconnect();
});

// ── Centralized revocation (Phase 2.7 security closure) ────────────────────
// A subscription is not considered revoked because a socket left a room. It is
// only revoked when the client actually stops receiving protected broadcasts
// after authorization changes. Each test below (1) establishes a live private
// subscription, (2) revokes authorization, (3) emits a protected event, and
// (4) asserts the revoked client does NOT receive it. Unrelated valid
// subscriptions are asserted to survive.

const waitForRevoked = (socket, ms = 3000) =>
  new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout waiting for room_access_revoked')), ms);
    socket.once('room_access_revoked', (data) => { clearTimeout(to); resolve(data); });
  });

const expectNoEvent = (socket, event, ms = 1500) =>
  new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; socket.off(event, onEvt); resolve(false); }
    }, ms);
    const onEvt = () => {
      if (!settled) { settled = true; clearTimeout(timer); resolve(true); }
    };
    socket.on(event, onEvt);
  });

const probeRoom = (room, payload = { probe: true }) => {
  const ioNow = require('../src/config/socket').getIO();
  ioNow.to(room).emit('queue:state_changed', payload);
};

const expectEventOn = (socket, event, room, ms = 2000) =>
  new Promise((resolve) => {
    const to = setTimeout(() => resolve(false), ms);
    socket.once(event, () => { clearTimeout(to); resolve(true); });
    probeRoom(room);
  });

test('assignment deactivation revokes an already-joined counter room (real service path)', async () => {
  const fixture = global.__socketFixture;
  const membershipService = require('../src/services/membership.service');

  const staff = await connectClient(staffToken);
  const joined = await joinRoom(staff, `counter:${counterA._id}`);
  assert.equal(joined.ok, true);

  // Before revocation the client receives protected events on the counter room.
  assert.equal(await expectEventOn(staff, 'queue:state_changed', `counter:${counterA._id}`), true);

  // Deactivate via the REAL assignment service (the same code path a manager's
  // deactivate endpoint hits) — this triggers the centralized revocation hook.
  await membershipService.setBranchAssignmentStatus(String(fixture.staffAssignment._id), BRANCH_ASSIGNMENT_STATUS.INACTIVE);

  // The client is notified that its private subscription was revoked.
  const revoked = await waitForRevoked(staff);
  assert.equal(revoked.room, `counter:${counterA._id}`);

  // A protected event emitted AFTER revocation must NOT reach the client.
  const noEvent = expectNoEvent(staff, 'queue:state_changed');
  probeRoom(`counter:${counterA._id}`);
  assert.equal(await noEvent, false, 'revoked socket must not receive protected events');

  // An unrelated valid subscription (owner's org room) is preserved.
  const ownerSocket = await connectClient(signToken(owner));
  const ownerJoined = await joinRoom(ownerSocket, `org:${orgA._id}`);
  assert.equal(ownerJoined.ok, true);
  assert.equal(await expectEventOn(ownerSocket, 'queue:state_changed', `org:${orgA._id}`), true);
  ownerSocket.disconnect();

  await membershipService.setBranchAssignmentStatus(String(fixture.staffAssignment._id), BRANCH_ASSIGNMENT_STATUS.ACTIVE);
  staff.disconnect();
});

test('membership deactivation revokes already-joined private rooms', async () => {
  const fixture = global.__socketFixture;
  const { revalidateAll } = require('../src/services/socketAccess.service');

  const s = await connectClient(staffToken);
  assert.equal((await joinRoom(s, `counter:${counterA._id}`)).ok, true);
  assert.equal((await joinRoom(s, `branch:${branchA._id}`)).ok, true);

  await OrganizationMembership.updateOne({ _id: fixture.staffMembership._id }, { status: MEMBERSHIP_STATUS.INACTIVE });

  // Lifecycle deactivation is enforced by the centralized revalidation pass
  // (the same routine the sweep and org-lifecycle hooks invoke).
  await revalidateAll();

  await waitForRevoked(s);
  const noEvent = expectNoEvent(s, 'queue:state_changed');
  probeRoom(`counter:${counterA._id}`);
  assert.equal(await noEvent, false, 'membership-revoked socket must not receive protected events');

  // New joins are denied after revocation.
  const err = await joinRoom(s, `branch:${branchA._id}`);
  assert.equal(err.ok, false);

  await OrganizationMembership.updateOne({ _id: fixture.staffMembership._id }, { status: MEMBERSHIP_STATUS.ACTIVE });
  s.disconnect();
});

test('organization SUSPENDED revokes private rooms (lifecycle)', async () => {
  const { ORGANIZATION_LIFECYCLE } = require('../src/constants');
  const { revalidateAll } = require('../src/services/socketAccess.service');

  const s = await connectClient(signToken(owner));
  assert.equal((await joinRoom(s, `org:${orgA._id}`)).ok, true);

  await Organization.findByIdAndUpdate(orgA._id, { status: ORGANIZATION_LIFECYCLE.SUSPENDED });
  await revalidateAll();

  await waitForRevoked(s);
  const noEvent = expectNoEvent(s, 'queue:state_changed');
  probeRoom(`org:${orgA._id}`);
  assert.equal(await noEvent, false, 'suspended-org socket must not receive org room events');

  await Organization.findByIdAndUpdate(orgA._id, { status: ORGANIZATION_LIFECYCLE.ACTIVE });
  s.disconnect();
});

test('organization ARCHIVED revokes private rooms (lifecycle)', async () => {
  const { ORGANIZATION_LIFECYCLE } = require('../src/constants');
  const { revalidateAll } = require('../src/services/socketAccess.service');

  const s = await connectClient(signToken(owner));
  assert.equal((await joinRoom(s, `org:${orgA._id}`)).ok, true);

  await Organization.findByIdAndUpdate(orgA._id, { status: ORGANIZATION_LIFECYCLE.ARCHIVED });
  await revalidateAll();

  await waitForRevoked(s);
  const noEvent = expectNoEvent(s, 'queue:state_changed');
  probeRoom(`org:${orgA._id}`);
  assert.equal(await noEvent, false, 'archived-org socket must not receive org room events');

  await Organization.findByIdAndUpdate(orgA._id, { status: ORGANIZATION_LIFECYCLE.ACTIVE });
  s.disconnect();
});

test('assignment expiry (validUntil passed) revokes an already-joined counter room', async () => {
  const fixture = global.__socketFixture;
  const { revalidateAll } = require('../src/services/socketAccess.service');

  const s = await connectClient(staffToken);
  assert.equal((await joinRoom(s, `counter:${counterA._id}`)).ok, true);

  // An ACTIVE assignment whose window has already closed must evict the socket.
  await BranchAssignment.updateOne(
    { _id: fixture.staffAssignment._id },
    { status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, validFrom: new Date(Date.now() - 60 * 60 * 1000), validUntil: new Date(Date.now() - 60 * 1000) }
  );
  await revalidateAll();

  await waitForRevoked(s);
  const noEvent = expectNoEvent(s, 'queue:state_changed');
  probeRoom(`counter:${counterA._id}`);
  assert.equal(await noEvent, false, 'expired-assignment socket must not receive protected events');

  await BranchAssignment.updateOne(
    { _id: fixture.staffAssignment._id },
    { status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, validFrom: null, validUntil: null }
  );
  s.disconnect();
});

test('periodic sweep revokes expired assignment within one sweep interval (delay measured)', async () => {
  const fixture = global.__socketFixture;
  // Exercise the REAL periodic sweep (the same routine server.js starts), not a
  // manual revalidateAll() call. A short interval is used so the delay is
  // observable; the production default interval is 30s.
  const SWEEP_MS = 200;
  const MAX_ALLOWED_MS = 2500;

  const s = await connectClient(staffToken);
  assert.equal((await joinRoom(s, `counter:${counterA._id}`)).ok, true);

  await BranchAssignment.updateOne(
    { _id: fixture.staffAssignment._id },
    { status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, validFrom: new Date(Date.now() - 60 * 60 * 1000), validUntil: new Date(Date.now() - 60 * 1000) }
  );

  const started = Date.now();
  startSocketAccessSweep(SWEEP_MS);
  const revoked = await waitForRevoked(s, MAX_ALLOWED_MS);
  const elapsed = Date.now() - started;
  stopSocketAccessSweep();

  assert.equal(revoked.room, `counter:${counterA._id}`);
  // The sweep must evict on its own (without a manual revalidateAll) within a
  // bounded delay — one interval plus the revalidation work.
  assert.ok(elapsed <= MAX_ALLOWED_MS, `sweep revocation took ${elapsed}ms (> ${MAX_ALLOWED_MS}ms)`);

  const noEvent = expectNoEvent(s, 'queue:state_changed');
  probeRoom(`counter:${counterA._id}`);
  assert.equal(await noEvent, false, 'expired-assignment socket must not receive protected events');

  await BranchAssignment.updateOne(
    { _id: fixture.staffAssignment._id },
    { status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, validFrom: null, validUntil: null }
  );
  s.disconnect();
});

// ── Socket.IO CORS / origin policy (2.8.1) ────────────────────────────────────
// The server enforces the same environment-scoped allowed-origin list used by
// Express via the Socket.IO handshake (cors + allowRequest). HTTP polling
// reflects CORS headers; WebSocket upgrades are origin-checked in allowRequest.
// In test mode the allowed origins include the localhost Vite origins, so
// http://localhost:5173 is permitted and https://evil.example.com is not.

const ALLOWED_ORIGIN = 'http://localhost:5173';
const REJECTED_ORIGIN = 'https://evil.example.com';

// Read the initial polling handshake to completion and ask the server to close
// the connection, so these raw CORS probes do not leave idle keep-alive sockets.
const pollWithOrigin = (origin) =>
  new Promise((resolve, reject) => {
    const headers = { Connection: 'close' };
    if (origin) headers.Origin = origin;
    const req = http.get(`${baseUrl}/socket.io/?EIO=4&transport=polling`, {
      agent: false,
      headers,
    }, (res) => {
      const response = { status: res.statusCode, headers: res.headers };
      res.once('end', () => resolve(response));
      res.once('error', reject);
      res.once('aborted', () => reject(new Error('Socket.IO polling response was aborted')));
      res.resume();
    });
    req.on('error', (err) => {
      reject(err);
    });
  });

const connectWithOrigin = (origin, token = null) =>
  new Promise((resolve, reject) => {
    const opts = {
      reconnection: false,
      timeout: 4000,
      transports: ['websocket'],
      extraHeaders: origin ? { Origin: origin } : {},
    };
    if (token) opts.auth = { token };
    const socket = trackClient(Client(baseUrl, opts));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });

test('Socket.IO polling: allowed origin receives Access-Control-Allow-Origin', async () => {
  const res = await pollWithOrigin(ALLOWED_ORIGIN);
  assert.equal(res.headers['access-control-allow-origin'], ALLOWED_ORIGIN);
});

test('Socket.IO polling: unauthorized origin is not granted ACAO', async () => {
  const res = await pollWithOrigin(REJECTED_ORIGIN);
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('Socket.IO websocket: allowed origin connects (guest)', async () => {
  const s = await connectWithOrigin(ALLOWED_ORIGIN);
  assert.ok(s.id);
  s.disconnect();
});

test('Socket.IO websocket: unauthorized origin handshake is rejected', async () => {
  // The security invariant is that a browser session from a non-allowed origin
  // must NEVER establish a WebSocket connection. socket.io-client may surface
  // the refusal as a connect_error or simply never connect (timeout), so we
  // assert on the outcome, not on a brittle error string.
  const outcome = await new Promise((resolve) => {
    let settled = false;
    let timer;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* already closed */ }
      resolve(result);
    };
    const socket = trackClient(Client(baseUrl, {
      reconnection: false,
      timeout: 2000,
      transports: ['websocket'],
      extraHeaders: { Origin: REJECTED_ORIGIN },
    }));
    socket.on('connect', () => finish('connected'));
    socket.on('connect_error', () => finish('error'));
    socket.on('disconnect', () => finish('disconnect'));
    // Landmine in case neither event fires within the window.
    timer = setTimeout(() => finish('timeout'), 2500);
  });
  assert.notEqual(outcome, 'connected', 'unauthorized origin must not establish a WebSocket connection');
});

test('Socket.IO websocket: authenticated client from allowed origin still works', async () => {
  const s = await connectWithOrigin(ALLOWED_ORIGIN, staffToken);
  assert.ok(s.id);
  const res = await joinRoom(s, `counter:${counterA._id}`);
  assert.equal(res.ok, true);
  s.disconnect();
});

test('Socket.IO: connection without Origin header is still permitted (native client)', async () => {
  const s = await connectClient();
  assert.ok(s.id);
  s.disconnect();
});
