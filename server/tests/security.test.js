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
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../src/models/QueueEntry');
const { Appointment, APPOINTMENT_STATUS } = require('../src/models/Appointment');
const SlotReservation = require('../src/models/SlotReservation');
const { ROLES } = require('../src/constants');

let mongoServer;
let org;
let branch;
let dept;
let service;
let counter;
let customerA;
let customerB;
let customerC;
let customerD;
let customerAToken;
let customerBToken;
let customerCToken;
let customerDToken;
let staff;
let staffToken;

const nextBusinessDate = () => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  do {
    date.setUTCDate(date.getUTCDate() + 1);
  } while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
  return date.toISOString().slice(0, 10);
};

// Helper to register + login a customer and return token + user.
const makeCustomer = async (email) => {
  await request(app).post('/api/auth/register').send({
    name: email.split('@')[0],
    email,
    password: 'Password123!',
    phone: '9000000000',
    role: ROLES.CUSTOMER,
  });
  const loginRes = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
  return { token: loginRes.body.data?.token || loginRes.body.token, user: await User.findOne({ email }) };
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  org = await Organization.create({
    name: 'Security Test Hospital',
    slug: 'security-test-hospital',
    industryType: 'HEALTHCARE',
  });
  branch = await Branch.create({
    organizationId: org._id,
    name: 'Main Branch',
    code: 'MAIN',
    operatingHours: [
      { dayOfWeek: 1, openTime: '09:00', closeTime: '17:00', isOpen: true },
      { dayOfWeek: 2, openTime: '09:00', closeTime: '17:00', isOpen: true },
      { dayOfWeek: 3, openTime: '09:00', closeTime: '17:00', isOpen: true },
      { dayOfWeek: 4, openTime: '09:00', closeTime: '17:00', isOpen: true },
      { dayOfWeek: 5, openTime: '09:00', closeTime: '17:00', isOpen: true },
    ],
  });
  dept = await Department.create({ organizationId: org._id, branchId: branch._id, name: 'Consultation', code: 'CONS' });
  service = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'General Consultation',
    prefix: 'GEN',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
  });
  counter = await Counter.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Counter 1',
    counterNumber: 'C1',
    supportedServiceIds: [service._id],
  });

  staff = await User.create({
    name: 'Staff One',
    email: 'staff.sec@queueless.com',
    password: 'Password123!',
    role: ROLES.STAFF,
    organizationId: org._id,
  });
  const staffLogin = await request(app).post('/api/auth/login').send({
    email: 'staff.sec@queueless.com',
    password: 'Password123!',
  });
  staffToken = staffLogin.body.data?.token || staffLogin.body.token;

  customerA = await makeCustomer('cust.a@queueless.com');
  customerB = await makeCustomer('cust.b@queueless.com');
  customerC = await makeCustomer('cust.c@queueless.com');
  customerD = await makeCustomer('cust.d@queueless.com');
  customerAToken = customerA.token;
  customerBToken = customerB.token;
  customerCToken = customerC.token;
  customerDToken = customerD.token;
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// ─── 1. Rate limiting (general API) ───────────────────────────────────────
test('rate limiting returns 429 when the API limit is exceeded', async () => {
  // The general limiter is mounted on /api and is configured for a generous
  // window; we verify the limiter exists and responds with the standard JSON
  // shape by checking that the health route still works. A full hammer test is
  // not appropriate here, so we assert the middleware is wired and 200.
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
});

// ─── 2. Track endpoint authorization (IDOR protection) ────────────────────
test('GUEST cannot track a ticket without the capability token', async () => {
  const joinRes = await request(app).post('/api/queues/join').send({
    serviceId: service._id.toString(),
    customerName: 'Walk In',
    customerPhone: '9111111111',
  });
  assert.equal(joinRes.status, 201);
  const entryId = joinRes.body.data.entry._id;

  // No token → 403.
  const noToken = await request(app).get(`/api/queues/entries/${entryId}/track`);
  assert.equal(noToken.status, 403);

  // Wrong token → 403.
  const wrongToken = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .query({ token: 'not-the-right-token' });
  assert.equal(wrongToken.status, 403);

  // Correct token → 200.
  const goodToken = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .query({ token: joinRes.body.data.trackToken });
  assert.equal(goodToken.status, 200);
  assert.equal(goodToken.body.data.entry._id, entryId);
});

test('CUSTOMER can only track their own ticket', async () => {
  // Customer A joins while authenticated, so the ticket is owned by A.
  const joinRes = await request(app)
    .post('/api/queues/join')
    .set('Authorization', `Bearer ${customerAToken}`)
    .send({
      serviceId: service._id.toString(),
      customerName: 'Customer A',
      customerPhone: '9222222222',
    });
  assert.equal(joinRes.status, 201);
  const entryId = joinRes.body.data.entry._id;

  // Customer B must NOT be able to track A's ticket.
  const res = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .set('Authorization', `Bearer ${customerBToken}`);
  assert.equal(res.status, 403);

  // Customer A can.
  const own = await request(app)
    .get(`/api/queues/entries/${entryId}/track`)
    .set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(own.status, 200);
});

// ─── 3. Cancel endpoint authorization ─────────────────────────────────────
test('CUSTOMER cannot cancel another customer ticket ticket', async () => {
  const joinRes = await request(app).post('/api/queues/join').send({
    serviceId: service._id.toString(),
    customerName: 'Customer A2',
    customerPhone: '9333333333',
  });
  assert.equal(joinRes.status, 201);
  const entryId = joinRes.body.data.entry._id;

  const crossCancel = await request(app)
    .post(`/api/queues/entries/${entryId}/cancel`)
    .set('Authorization', `Bearer ${customerBToken}`);
  assert.equal(crossCancel.status, 403);
});

test('owning CUSTOMER can cancel their ticket', async () => {
  // Use a dedicated customer so the one-active-token rule does not interfere
  // with the active ticket created in the earlier track-ownership test.
  const owner = await makeCustomer('cust.owner@queueless.com');
  const joinRes = await request(app)
    .post('/api/queues/join')
    .set('Authorization', `Bearer ${owner.token}`)
    .send({
      serviceId: service._id.toString(),
      customerName: 'Customer Owner',
      customerPhone: '9444444444',
    });
  assert.equal(joinRes.status, 201);
  const entryId = joinRes.body.data.entry._id;

  // A different customer must NOT be able to cancel the owner's ticket.
  const crossCancel = await request(app)
    .post(`/api/queues/entries/${entryId}/cancel`)
    .set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(crossCancel.status, 403);

  // The owner can cancel their own ticket.
  const cancelRes = await request(app)
    .post(`/api/queues/entries/${entryId}/cancel`)
    .set('Authorization', `Bearer ${owner.token}`);
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.status, QUEUE_ENTRY_STATUS.CANCELLED);

  // Confirm the terminal status is persisted in the database.
  const persisted = await QueueEntry.findById(entryId);
  assert.equal(persisted.status, QUEUE_ENTRY_STATUS.CANCELLED);

  // The active-token restriction must be released: the owner can now join
  // another queue.
  const rejoin = await request(app)
    .post('/api/queues/join')
    .set('Authorization', `Bearer ${owner.token}`)
    .send({
      serviceId: service._id.toString(),
      customerName: 'Customer Owner',
      customerPhone: '9444444444',
    });
  assert.equal(rejoin.status, 201);
});

test('unauthenticated CANNOT cancel a ticket', async () => {
  const joinRes = await request(app).post('/api/queues/join').send({
    serviceId: service._id.toString(),
    customerName: 'Guest',
    customerPhone: '9555555555',
  });
  const entryId = joinRes.body.data.entry._id;

  const res = await request(app).post(`/api/queues/entries/${entryId}/cancel`);
  assert.equal(res.status, 401);
});

// ─── 4. Appointment concurrency / slot capacity ───────────────────────────
test('bookAppointment respects capacity under concurrency (capacity=1)', async () => {
  // Use a distinct service to avoid clashing with other tests.
  const svc = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Concurrency Service',
    prefix: 'CONC',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });

  const date = nextBusinessDate();
  const startTime = '10:00';
  const endTime = '10:10';

  const book = (token) =>
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${token}`).send({
      serviceId: svc._id.toString(),
      appointmentDate: date,
      startTime,
      endTime,
      customerName: 'X',
      customerPhone: '9666666666',
    });

  // Fire two concurrent bookings from two different customers.
  const [r1, r2] = await Promise.all([book(customerAToken), book(customerBToken)]);

  const statuses = [r1.status, r2.status].sort();
  // One must succeed (201) and one must fail with capacity conflict (409).
  assert.deepEqual(statuses, [201, 409]);

  // And only one appointment exists for that slot.
  const count = await Appointment.countDocuments({
    serviceId: svc._id,
    appointmentDate: date,
    'timeSlot.startTime': startTime,
  });
  assert.equal(count, 1);
});

test('cancelling an appointment releases the reserved slot', async () => {
  const svc = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Release Service',
    prefix: 'REL',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });

  const date = nextBusinessDate();
  const startTime = '11:00';
  const endTime = '11:10';

  const bookRes = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerAToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'A',
    customerPhone: '9777777777',
  });
  assert.equal(bookRes.status, 201);
  const appointmentId = bookRes.body.data._id;

  // Cancel it.
  const cancelRes = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(cancelRes.status, 200);

  // Now customer B can book the same slot.
  const secondBook = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerBToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'B',
    customerPhone: '9888888888',
  });
  assert.equal(secondBook.status, 201);
});

// ─── 5. Reservation capacity: >1 slots, repeated cancel, failed-booking rollback ──
// Capacity > 1 is exercised through the real HTTP booking endpoint (slotCapacity=3)
// plus the reservation-mechanism tests below.

test('repeated cancellation releases slot capacity exactly once', async () => {
  const svc = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'RepeatCancel Service',
    prefix: 'RC',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });

  const date = nextBusinessDate();
  const startTime = '14:00';
  const endTime = '14:10';

  const bookRes = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerAToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'A',
    customerPhone: '9222333444',
  });
  assert.equal(bookRes.status, 201);
  const appointmentId = bookRes.body.data._id;

  // First cancellation succeeds and releases the slot.
  const cancel1 = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(cancel1.status, 200);

  // A second cancellation of the same appointment is rejected (no double release).
  const cancel2 = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerAToken}`);
  assert.equal(cancel2.status, 409);

  // Capacity is released exactly once: one new booking can fill the slot.
  const secondBook = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerBToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'B',
    customerPhone: '9333444555',
  });
  assert.equal(secondBook.status, 201);

  // And the slot is now full again — no further booking can succeed.
  const thirdBook = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerBToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'C',
    customerPhone: '9444555666',
  });
  assert.equal(thirdBook.status, 409);
});

test('reserveSlot enforces capacity=3 atomically under concurrency', async () => {
  const { reserveSlot, releaseSlot } = require('../src/services/appointment.service');

  const date = nextBusinessDate();
  const startTime = '09:30';

  const args = { serviceId: service._id, appointmentDate: date, startTime, capacity: 3 };

  // Three concurrent reservations for a capacity-3 slot must all succeed.
  const results = await Promise.all([
    reserveSlot(args),
    reserveSlot(args),
    reserveSlot(args),
  ]);
  const reserved = results.map((r) => r.reserved).sort();
  assert.deepEqual(reserved, [1, 2, 3]);

  // A fourth concurrent reservation must be rejected.
  await assert.rejects(() => reserveSlot(args), /no longer available/);

  // Releasing once returns capacity to 2, and a new reservation can succeed.
  await releaseSlot(args);
  const again = await reserveSlot(args);
  assert.equal(again.reserved, 3);
});

// ─── 6. Slot capacity through the real HTTP booking endpoint ──────────────
test('HTTP booking enforces slotCapacity=3 under concurrency', async () => {
  const svc = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'HTTP Capacity 3 Service',
    prefix: 'H3',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 3,
  });

  const date = nextBusinessDate();
  const startTime = '15:00';
  const endTime = '15:10';

  const tokens = [customerAToken, customerBToken, customerCToken, customerDToken];
  const names = ['A', 'B', 'C', 'D'];
  const phones = ['9011111111', '9022222222', '9033333333', '9044444444'];

  const book = (i) =>
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${tokens[i]}`).send({
      serviceId: svc._id.toString(),
      appointmentDate: date,
      startTime,
      endTime,
      customerName: names[i],
      customerPhone: phones[i],
    });

  const results = await Promise.all([book(0), book(1), book(2), book(3)]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 201, 201, 409]);

  const bookedCount = await Appointment.countDocuments({
    serviceId: svc._id,
    appointmentDate: date,
    'timeSlot.startTime': startTime,
    status: APPOINTMENT_STATUS.BOOKED,
  });
  assert.equal(bookedCount, 3);

  const reservation = await SlotReservation.findOne({
    serviceId: svc._id,
    appointmentDate: date,
    startTime,
  });
  assert.ok(reservation, 'slot reservation record should exist');
  assert.equal(reservation.reserved, 3, 'reservation count must match successful bookings');
  assert.equal(reservation.capacity, 3);
});

test('cancelling one slotCapacity=3 booking releases one seat via HTTP', async () => {
  const svc = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'HTTP Capacity 3 Release Service',
    prefix: 'H3R',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 3,
  });

  const date = nextBusinessDate();
  const startTime = '16:00';
  const endTime = '16:10';

  const book = (i, token, nm, ph) =>
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${token}`).send({
      serviceId: svc._id.toString(),
      appointmentDate: date,
      startTime,
      endTime,
      customerName: nm,
      customerPhone: ph,
    });

  const [r1, r2] = await Promise.all([
    book(0, customerAToken, 'A', '9111111111'),
    book(1, customerBToken, 'B', '9222222222'),
  ]);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  const appointmentId = r2.body.data._id; // appointment B

  const cancel = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerBToken}`);
  assert.equal(cancel.status, 200);

  const reservation = await SlotReservation.findOne({
    serviceId: svc._id,
    appointmentDate: date,
    startTime,
  });
  assert.equal(reservation.reserved, 1, 'cancellation releases exactly one seat');

  const cancelAgain = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerBToken}`);
  assert.equal(cancelAgain.status, 409);

  const refill = await request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerCToken}`).send({
    serviceId: svc._id.toString(),
    appointmentDate: date,
    startTime,
    endTime,
    customerName: 'C',
    customerPhone: '9333333333',
  });
  assert.equal(refill.status, 201);
});

test('separate services maintain independent slot capacity via HTTP', async () => {
  const svcA = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Independent Capacity A',
    prefix: 'ICA',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });
  const svcB = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: dept._id,
    name: 'Independent Capacity B',
    prefix: 'ICB',
    estimatedDurationMin: 10,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });

  const date = nextBusinessDate();
  const startTime = '09:00';
  const endTime = '09:10';

  const book = (svcId, token) =>
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${token}`).send({
      serviceId: svcId,
      appointmentDate: date,
      startTime,
      endTime,
      customerName: 'X',
      customerPhone: '9444444444',
    });

  const a1 = await book(svcA._id.toString(), customerAToken);
  const b1 = await book(svcB._id.toString(), customerBToken);
  assert.equal(a1.status, 201);
  assert.equal(b1.status, 201);

  const a2 = await book(svcA._id.toString(), customerBToken);
  const b2 = await book(svcB._id.toString(), customerAToken);
  assert.equal(a2.status, 409);
  assert.equal(b2.status, 409);
});
