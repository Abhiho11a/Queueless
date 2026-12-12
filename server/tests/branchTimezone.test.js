/**
 * BUG-08 integration tests — branch-local operational dates and windows.
 *
 * Uses node:test mock timers (Date only) to pin "now" at instants where the
 * branch-local calendar day differs from the UTC day, proving:
 *  - queue join/call-next use the branch operational date (token sequence
 *    resets at branch midnight, not UTC midnight);
 *  - appointment slot availability and check-in windows interpret wall
 *    times in the branch timezone;
 *  - a UTC branch behaves exactly as before;
 *  - branch timezone validation on create/update.
 */

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'LEGACY';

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
const { ROLES } = require('../src/constants');
const appointmentService = require('../src/services/appointment.service');

const ALL_DAYS_OPEN = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek, openTime: '09:00', closeTime: '17:00', isOpen: true,
}));

let mongoServer;
let org;
let kolkataBranch;
let utcBranch;
let kolkataService;
let utcService;
let counterKolkata;
let adminToken;
let staffToken;
let customer;
let customerToken;

const login = async (email, password = 'Password123!') => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data?.token || res.body.token;
};

const fixNow = (t, isoInstant) => {
  t.mock.timers.enable({ now: new Date(isoInstant).getTime(), apis: ['Date'] });
  t.after(() => t.mock.timers.reset());
};

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.init(), Branch.init()]);

  org = await Organization.create({ name: 'TZ Org', slug: 'tz-org', industryType: 'HEALTHCARE' });
  kolkataBranch = await Branch.create({
    organizationId: org._id, name: 'Kolkata Branch', code: 'KOL', timezone: 'Asia/Kolkata',
    operatingHours: ALL_DAYS_OPEN,
  });
  utcBranch = await Branch.create({
    organizationId: org._id, name: 'UTC Branch', code: 'UTC1', operatingHours: ALL_DAYS_OPEN,
  });

  const deptK = await Department.create({ organizationId: org._id, branchId: kolkataBranch._id, name: 'K Dept', code: 'KD' });
  const deptU = await Department.create({ organizationId: org._id, branchId: utcBranch._id, name: 'U Dept', code: 'UD' });

  kolkataService = await Service.create({
    organizationId: org._id, branchId: kolkataBranch._id, departmentId: deptK._id,
    name: 'Kolkata Service', prefix: 'KOL', estimatedDurationMin: 30, bufferTimeMin: 0, slotCapacity: 5,
  });
  utcService = await Service.create({
    organizationId: org._id, branchId: utcBranch._id, departmentId: deptU._id,
    name: 'UTC Service', prefix: 'UTC', estimatedDurationMin: 30, bufferTimeMin: 0, slotCapacity: 5,
  });

  counterKolkata = await Counter.create({
    organizationId: org._id, branchId: kolkataBranch._id, departmentId: deptK._id,
    counterNumber: 'KC1', supportedServiceIds: [kolkataService._id],
  });

  await User.create({
    name: 'TZ Admin', email: 'tz.admin@qa.com', password: 'Password123!',
    role: ROLES.ORGANIZATION_ADMIN, organizationId: org._id,
  });
  adminToken = await login('tz.admin@qa.com');

  await User.create({
    name: 'TZ Staff', email: 'tz.staff@qa.com', password: 'Password123!',
    role: ROLES.STAFF, organizationId: org._id, assignedBranchId: kolkataBranch._id,
  });
  staffToken = await login('tz.staff@qa.com');

  customer = await User.create({
    name: 'TZ Customer', email: 'tz.customer@qa.com', password: 'Password123!',
    role: ROLES.CUSTOMER,
  });
  customerToken = await login('tz.customer@qa.com');
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-08: invalid branch timezone is rejected on create and update', async () => {
  const badCreate = await request(app)
    .post(`/api/organizations/${org._id}/branches`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'Bad TZ', code: 'BADTZ', timezone: 'Mars/Olympus_Mons' });
  assert.equal(badCreate.status, 422, JSON.stringify(badCreate.body));

  const goodCreate = await request(app)
    .post(`/api/organizations/${org._id}/branches`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: 'NY Branch', code: 'NYC', timezone: 'America/New_York' });
  assert.equal(goodCreate.status, 201, JSON.stringify(goodCreate.body));
  assert.equal(goodCreate.body.data.timezone, 'America/New_York');

  const badUpdate = await request(app)
    .put(`/api/organizations/${org._id}/branches/${utcBranch._id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ timezone: 'Nowhere/Special' });
  assert.equal(badUpdate.status, 422, JSON.stringify(badUpdate.body));
});

test('BUG-08: queue day and token sequence follow branch-local midnight (Asia/Kolkata)', async (t) => {
  // 2026-01-01T20:00Z == 2026-01-02 01:30 in Kolkata, still 2026-01-01 in UTC.
  fixNow(t, '2026-01-01T20:00:00Z');

  const join1 = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(kolkataService._id), customerName: 'Guest One', customerPhone: '9300000001' });
  assert.equal(join1.status, 201, JSON.stringify(join1.body));
  assert.equal(join1.body.data.entry.date, '2026-01-02');
  assert.equal(join1.body.data.entry.tokenNumber, 'KOL-1');

  const join2 = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(kolkataService._id), customerName: 'Guest Two', customerPhone: '9300000002' });
  assert.equal(join2.body.data.entry.tokenNumber, 'KOL-2');

  // Staff call-next on the same branch-local day finds these tickets.
  const callNext = await request(app)
    .post('/api/queues/call-next')
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ counterId: String(counterKolkata._id) });
  assert.equal(callNext.status, 200, JSON.stringify(callNext.body));
  assert.equal(callNext.body.data.entry.tokenNumber, 'KOL-1');

  // Next branch-local day (2026-01-02T19:00Z == 2026-01-03 00:30 Kolkata):
  // the sequence restarts at 1 for the new operational date.
  t.mock.timers.setTime(new Date('2026-01-02T19:00:00Z').getTime());
  const join3 = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(kolkataService._id), customerName: 'Guest Three', customerPhone: '9300000003' });
  assert.equal(join3.status, 201, JSON.stringify(join3.body));
  assert.equal(join3.body.data.entry.date, '2026-01-03');
  assert.equal(join3.body.data.entry.tokenNumber, 'KOL-1');
});

test('BUG-08: UTC branch keeps legacy UTC operational behavior', async (t) => {
  // Same instant that is "tomorrow" in Kolkata is still Jan 1 in UTC.
  fixNow(t, '2026-01-01T20:00:00Z');

  const join = await request(app)
    .post('/api/queues/join')
    .send({ serviceId: String(utcService._id), customerName: 'UTC Guest', customerPhone: '9300000009' });
  assert.equal(join.status, 201, JSON.stringify(join.body));
  assert.equal(join.body.data.entry.date, '2026-01-01');
});

test('BUG-08: appointment slots and check-in use branch-local wall time', async (t) => {
  // 2026-01-02T04:20Z == 09:50 in Kolkata on 2026-01-02.
  fixNow(t, '2026-01-02T04:20:00Z');

  // Slot availability: 09:30 local is already past; 10:00 local is upcoming.
  const slots = await request(app)
    .get('/api/appointments/slots')
    .query({ serviceId: String(kolkataService._id), date: '2026-01-02' });
  assert.equal(slots.status, 200, JSON.stringify(slots.body));
  const byStart = Object.fromEntries(slots.body.data.slots.map((s) => [s.startTime, s.isAvailable]));
  assert.equal(byStart['09:30'], false);
  assert.equal(byStart['10:00'], true);

  // Book the 10:00 local appointment as the customer.
  const booked = await request(app)
    .post('/api/appointments/book')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      serviceId: String(kolkataService._id),
      appointmentDate: '2026-01-02',
      startTime: '10:00',
      endTime: '10:30',
      customerName: 'TZ Customer',
      customerPhone: '9000000000',
    });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const appointmentId = booked.body.data._id || booked.body.data.appointment?._id;
  assert.ok(appointmentId, JSON.stringify(booked.body));

  // Confirm as an org-wide staff scope, then check in at 09:50 local —
  // inside the 15-minute early window in branch time. (Under the old UTC
  // interpretation, 10:00Z had not started yet at 04:20Z and this failed.)
  await appointmentService.confirmAppointment(appointmentId, {
    organizationId: org._id, orgWide: true, branches: null, services: [],
  });
  const checkedIn = await appointmentService.checkInAppointment(
    appointmentId,
    { id: String(customer._id), role: 'CUSTOMER' }
  );
  assert.equal(checkedIn.queueEntry.date, '2026-01-02');
  assert.equal(checkedIn.appointment.status, 'IN_QUEUE');
});
