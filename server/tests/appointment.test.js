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
const { Appointment, APPOINTMENT_STATUS } = require('../src/models/Appointment');
const SlotReservation = require('../src/models/SlotReservation');
const { QueueEntry } = require('../src/models/QueueEntry');
const Queue = require('../src/models/Queue');
const TokenSequence = require('../src/models/TokenSequence');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS } = require('../src/constants');
const queueService = require('../src/services/queue.service');

let mongoServer;
let org;
let branch;
let department;
let service;
let customer;
let otherCustomer;
let staff;
let orgAdmin;
let customerToken;
let otherCustomerToken;
let staffToken;
let orgAdminToken;

const utcDate = (offsetDays = 0) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

const login = async (email) => {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'password123' });
  assert.equal(response.status, 200);
  return response.body.data.token;
};

const book = (token, appointmentDate, startTime = '09:00', endTime = '09:30') =>
  request(app)
    .post('/api/appointments/book')
    .set('Authorization', `Bearer ${token}`)
    .send({
      serviceId: service._id,
      appointmentDate,
      startTime,
      endTime,
      customerName: 'Test Customer',
      customerPhone: '+1-555-9012',
    });

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    Appointment.init(),
    SlotReservation.init(),
    QueueEntry.init(),
    Queue.init(),
    TokenSequence.init(),
  ]);

  org = await Organization.create({
    name: 'Appointment Test Clinic',
    slug: 'appointment-test-clinic',
    industryType: 'HEALTHCARE',
  });
  branch = await Branch.create({
    organizationId: org._id,
    name: 'Main Branch',
    code: 'MAIN',
    operatingHours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      openTime: '09:00',
      closeTime: '17:00',
      isOpen: true,
    })),
  });
  department = await Department.create({
    organizationId: org._id,
    branchId: branch._id,
    name: 'General',
    code: 'GEN',
  });
  service = await Service.create({
    organizationId: org._id,
    branchId: branch._id,
    departmentId: department._id,
    name: 'Consultation',
    prefix: 'APT',
    estimatedDurationMin: 30,
    bufferTimeMin: 5,
    slotCapacity: 1,
  });

  customer = await User.create({
    name: 'Sarah Connor',
    email: 'sarah@example.com',
    password: 'password123',
    phone: '+1-555-9012',
    role: ROLES.CUSTOMER,
  });
  otherCustomer = await User.create({
    name: 'John Doe',
    email: 'john@example.com',
    password: 'password123',
    phone: '+1-555-9013',
    role: ROLES.CUSTOMER,
  });
  staff = await User.create({
    name: 'Branch Staff',
    email: 'staff@example.com',
    password: 'password123',
    phone: '+1-555-9014',
    role: ROLES.STAFF,
    organizationId: org._id,
  });
  orgAdmin = await User.create({
    name: 'Organization Owner',
    email: 'owner@example.com',
    password: 'password123',
    phone: '+1-555-9015',
    role: ROLES.ORGANIZATION_ADMIN,
    organizationId: org._id,
  });
  await OrganizationMembership.create({
    userId: orgAdmin._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  const staffMembership = await OrganizationMembership.create({
    userId: staff._id,
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.STAFF,
    status: MEMBERSHIP_STATUS.ACTIVE,
  });
  await BranchAssignment.create({
    membershipId: staffMembership._id,
    organizationId: org._id,
    branchId: branch._id,
    assignedBy: staff._id,
    status: 'ACTIVE',
  });

  customerToken = await login('sarah@example.com');
  otherCustomerToken = await login('john@example.com');
  staffToken = await login('staff@example.com');
  orgAdminToken = await login('owner@example.com');
});

test.beforeEach(async () => {
  await Promise.all([
    Appointment.deleteMany({}),
    SlotReservation.deleteMany({}),
    QueueEntry.deleteMany({}),
    Queue.deleteMany({}),
    TokenSequence.deleteMany({}),
  ]);
  await Service.updateOne({ _id: service._id }, {
    $set: {
      estimatedDurationMin: 30,
      bufferTimeMin: 5,
      slotCapacity: 1,
      allowAppointments: true,
      isAppointmentOnly: false,
      minBookingLeadTimeMin: 0,
      cancellationCutoffMin: 60,
    },
  });
  await Organization.updateOne({ _id: org._id }, {
    $set: { 'settings.allowAppointments': true, 'settings.maxAdvanceBookingDays': 7 },
  });
  await Branch.updateOne({ _id: branch._id }, {
    $set: {
      operatingHours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
        dayOfWeek,
        openTime: '09:00',
        closeTime: '17:00',
        isOpen: true,
      })),
    },
  });
});

test.after(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

test('GET /api/appointments/slots uses branch hours and reports availability', async () => {
  const date = utcDate(1);
  const response = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${date}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.isOpen, true);
  assert.equal(response.body.data.slots[0].startTime, '09:00');
  assert.equal(response.body.data.slots[0].endTime, '09:30');
  assert.equal(response.body.data.slots[0].isAvailable, true);
});

test('appointment-only services reject walk-in queue requests', async () => {
  await Service.updateOne({ _id: service._id }, { $set: { isAppointmentOnly: true } });
  const response = await request(app)
    .post('/api/queues/join')
    .send({
      serviceId: service._id,
      customerName: 'Walk-in Customer',
      customerPhone: '+1-555-9016',
    });

  assert.equal(response.status, 409);
  assert.match(response.body.message, /appointments only/i);
  assert.equal(await QueueEntry.countDocuments({ serviceId: service._id }), 0);
});

test('organization configuration controls appointment policy and branch working hours', async () => {
  const serviceUpdate = await request(app)
    .patch(`/api/hierarchy/services/${service._id}/appointment-settings`)
    .set('Authorization', `Bearer ${orgAdminToken}`)
    .send({
      allowAppointments: false,
      slotCapacity: 3,
      bufferTimeMin: 10,
      minBookingLeadTimeMin: 30,
      cancellationCutoffMin: 120,
    });
  assert.equal(serviceUpdate.status, 200);
  assert.equal(serviceUpdate.body.data.allowAppointments, false);

  const unavailable = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${utcDate(1)}`);
  assert.equal(unavailable.status, 200);
  assert.equal(unavailable.body.data.slots.length, 0);

  const forbiddenSettingsChange = await request(app)
    .patch(`/api/hierarchy/services/${service._id}/appointment-settings`)
    .set('Authorization', `Bearer ${staffToken}`)
    .send({ allowAppointments: true });
  assert.equal(forbiddenSettingsChange.status, 403);

  await request(app)
    .patch(`/api/hierarchy/services/${service._id}/appointment-settings`)
    .set('Authorization', `Bearer ${orgAdminToken}`)
    .send({ allowAppointments: true });
  const date = utcDate(1);
  const closedDay = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const hours = branch.operatingHours.map((day) => ({
    dayOfWeek: day.dayOfWeek,
    openTime: day.openTime,
    closeTime: day.closeTime,
    isOpen: day.dayOfWeek !== closedDay,
  }));
  const branchUpdate = await request(app)
    .put(`/api/organizations/${org._id}/branches/${branch._id}`)
    .set('Authorization', `Bearer ${orgAdminToken}`)
    .send({ operatingHours: hours });
  assert.equal(branchUpdate.status, 200);
  const closedSlots = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${date}`);
  assert.equal(closedSlots.body.data.isOpen, false);

  const organizationUpdate = await request(app)
    .put(`/api/organizations/${org._id}`)
    .set('Authorization', `Bearer ${orgAdminToken}`)
    .send({ settings: { maxAdvanceBookingDays: 2 } });
  assert.equal(organizationUpdate.status, 200);
  const outsideWindow = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${utcDate(3)}`);
  assert.equal(outsideWindow.body.data.slots.length, 0);
});

test('parallel bookings cannot exceed the database-enforced slot capacity', async () => {
  const date = utcDate(1);
  const payload = {
    serviceId: service._id,
    appointmentDate: date,
    startTime: '09:00',
    endTime: '09:30',
    customerName: 'Concurrent Customer',
    customerPhone: '+1-555-9012',
  };
  const responses = await Promise.all([
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${customerToken}`).send(payload),
    request(app).post('/api/appointments/book').set('Authorization', `Bearer ${otherCustomerToken}`).send(payload),
  ]);

  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  assert.equal(await Appointment.countDocuments({ serviceId: service._id, appointmentDate: date }), 1);
  const reservation = await SlotReservation.findOne({ serviceId: service._id, appointmentDate: date, startTime: '09:00' });
  assert.equal(reservation.reserved, 1);
});

test('slot capacity greater than one is honored and duplicate customer submissions are rejected', async () => {
  await Service.updateOne({ _id: service._id }, { $set: { slotCapacity: 2 } });
  const date = utcDate(2);
  const first = await book(customerToken, date);
  assert.equal(first.status, 201);

  const duplicate = await book(customerToken, date);
  assert.equal(duplicate.status, 409);

  const availableAfterOne = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${date}`);
  assert.equal(availableAfterOne.body.data.slots[0].isAvailable, true);

  const second = await book(otherCustomerToken, date);
  assert.equal(second.status, 201);
  const availableAfterTwo = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${date}`);
  assert.equal(availableAfterTwo.body.data.slots[0].isAvailable, false);

  const reservation = await SlotReservation.findOne({ serviceId: service._id, appointmentDate: date, startTime: '09:00' });
  assert.equal(reservation.reserved, 2);
});

test('booking validates real dates and generated slot boundaries', async () => {
  const invalidDate = await book(customerToken, '2026-02-31');
  assert.equal(invalidDate.status, 422);

  const invalidSlot = await request(app)
    .post('/api/appointments/book')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      serviceId: service._id,
      appointmentDate: utcDate(1),
      startTime: '09:00',
      endTime: '10:00',
      customerName: 'Sarah Connor',
      customerPhone: '+1-555-9012',
    });
  assert.equal(invalidSlot.status, 409);
  assert.equal(await SlotReservation.countDocuments({}), 0);
});

test('cancellation is conditional, honors cutoff, and releases capacity once', async () => {
  const date = utcDate(1);
  const created = await book(customerToken, date);
  assert.equal(created.status, 201);

  const cancellation = await request(app)
    .patch(`/api/appointments/${created.body.data._id}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(cancellation.status, 200);
  assert.equal(cancellation.body.data.status, APPOINTMENT_STATUS.CANCELLED);

  const duplicateCancellation = await request(app)
    .patch(`/api/appointments/${created.body.data._id}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(duplicateCancellation.status, 409);

  const replacement = await book(otherCustomerToken, date);
  assert.equal(replacement.status, 201);
  const reservation = await SlotReservation.findOne({
    serviceId: service._id,
    appointmentDate: date,
    startTime: '09:00',
  });
  assert.equal(reservation.reserved, 1);
});

test('a repeated cancellation repairs an interrupted capacity release without decrementing twice', async () => {
  const date = utcDate(1);
  const created = await book(customerToken, date);
  assert.equal(created.status, 201);
  const appointmentId = created.body.data._id;

  await Appointment.updateOne(
    { _id: appointmentId },
    { $set: { status: APPOINTMENT_STATUS.CANCELLED }, $unset: { bookingKey: 1 } }
  );
  const beforeRetry = await SlotReservation.findOne({
    serviceId: service._id,
    appointmentDate: date,
    startTime: '09:00',
  });
  assert.equal(beforeRetry.reserved, 1);
  assert.ok(beforeRetry.appointmentIds.some((id) => String(id) === String(appointmentId)));

  const firstRetry = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(firstRetry.status, 409);

  const afterFirstRetry = await SlotReservation.findOne({ _id: beforeRetry._id });
  assert.equal(afterFirstRetry.reserved, 0);
  assert.ok(!afterFirstRetry.appointmentIds.some((id) => String(id) === String(appointmentId)));

  const secondRetry = await request(app)
    .patch(`/api/appointments/${appointmentId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(secondRetry.status, 409);
  assert.equal((await SlotReservation.findById(beforeRetry._id)).reserved, 0);
});

test('slot availability reconciles a terminal appointment reservation left behind by interruption', async () => {
  const date = utcDate(1);
  const created = await book(customerToken, date);
  assert.equal(created.status, 201);

  await Appointment.updateOne(
    { _id: created.body.data._id },
    { $set: { status: APPOINTMENT_STATUS.CANCELLED }, $unset: { bookingKey: 1 } }
  );
  const availability = await request(app)
    .get(`/api/appointments/slots?serviceId=${service._id}&date=${date}`);

  assert.equal(availability.status, 200);
  assert.equal(availability.body.data.slots[0].isAvailable, true);
  const reservation = await SlotReservation.findOne({
    serviceId: service._id,
    appointmentDate: date,
    startTime: '09:00',
  });
  assert.equal(reservation.reserved, 0);
  assert.equal(reservation.appointmentIds.length, 0);
});

test('cancellation is rejected once the configured cutoff has started', async () => {
  const actualNow = Date.now;
  const today = utcDate();
  const [year, month, day] = today.split('-').map(Number);
  Date.now = () => Date.UTC(year, month - 1, day, 8, 0);
  try {
    const created = await book(customerToken, today);
    assert.equal(created.status, 201);
    const response = await request(app)
      .patch(`/api/appointments/${created.body.data._id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(response.status, 409);
    assert.match(response.body.message, /cancellation cutoff/i);
    assert.equal((await Appointment.findById(created.body.data._id)).status, APPOINTMENT_STATUS.BOOKED);
  } finally {
    Date.now = actualNow;
  }
});

test('confirmed appointments check into one real queue entry and queue completion closes the appointment', async () => {
  const actualNow = Date.now;
  const today = utcDate();
  const [year, month, day] = today.split('-').map(Number);
  Date.now = () => Date.UTC(year, month - 1, day, 8, 50);
  try {
    const created = await book(customerToken, today);
    assert.equal(created.status, 201);
    const appointmentId = created.body.data._id;

    const unconfirmedCheckIn = await request(app)
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(unconfirmedCheckIn.status, 409);

    const otherOwnerCheckIn = await request(app)
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${otherCustomerToken}`);
    assert.equal(otherOwnerCheckIn.status, 404);

    const confirmed = await request(app)
      .patch(`/api/appointments/desk/${appointmentId}/confirm`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.data.status, APPOINTMENT_STATUS.CONFIRMED);

    const checkedIn = await request(app)
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(checkedIn.status, 200);
    assert.equal(checkedIn.body.data.appointment.status, APPOINTMENT_STATUS.IN_QUEUE);
    assert.equal(checkedIn.body.data.queueEntry.priorityScore, 10);

    const repeatedCheckIn = await request(app)
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(repeatedCheckIn.status, 200);
    assert.equal(String(repeatedCheckIn.body.data.queueEntry._id), String(checkedIn.body.data.queueEntry._id));
    assert.equal(await QueueEntry.countDocuments({ appointmentId }), 1);

    const completed = await queueService.updateEntryStatus(
      checkedIn.body.data.queueEntry._id,
      'CALLED',
      { staffId: staff._id, organizationId: org._id, scope: { orgWide: true } }
    );
    await queueService.updateEntryStatus(completed._id, 'IN_SERVICE', {
      staffId: staff._id,
      organizationId: org._id,
      scope: { orgWide: true },
    });
    await queueService.updateEntryStatus(completed._id, 'COMPLETED', {
      staffId: staff._id,
      organizationId: org._id,
      scope: { orgWide: true },
    });

    const appointment = await Appointment.findById(appointmentId);
    assert.equal(appointment.status, APPOINTMENT_STATUS.COMPLETED);
    const reservation = await SlotReservation.findOne({ serviceId: service._id, appointmentDate: today, startTime: '09:00' });
    assert.equal(reservation.reserved, 0);
  } finally {
    Date.now = actualNow;
  }
});

test('no-show releases capacity and customer ownership and staff branch scope are enforced', async () => {
  const pastDate = utcDate(-2);
  const noShowAppointment = await Appointment.create({
    organizationId: org._id,
    branchId: branch._id,
    serviceId: service._id,
    customerId: customer._id,
    customerName: 'Sarah Connor',
    customerPhone: '+1-555-9012',
    appointmentDate: pastDate,
    timeSlot: { startTime: '09:00', endTime: '09:30' },
    status: APPOINTMENT_STATUS.CONFIRMED,
  });
  await SlotReservation.create({
    serviceId: service._id,
    appointmentDate: pastDate,
    startTime: '09:00',
    capacity: 1,
    reserved: 1,
  });

  const otherCustomerDetails = await request(app)
    .get(`/api/appointments/my/${noShowAppointment._id}`)
    .set('Authorization', `Bearer ${otherCustomerToken}`);
  assert.equal(otherCustomerDetails.status, 404);

  const noShow = await request(app)
    .patch(`/api/appointments/desk/${noShowAppointment._id}/no-show`)
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(noShow.status, 200);
  assert.equal(noShow.body.data.status, APPOINTMENT_STATUS.NO_SHOW);
  assert.equal((await SlotReservation.findOne({ serviceId: service._id, appointmentDate: pastDate })).reserved, 0);
});

test('a staff member cannot operate on an appointment from another organization', async () => {
  const otherOrg = await Organization.create({
    name: 'Other Clinic',
    slug: 'other-appointment-clinic',
    industryType: 'HEALTHCARE',
  });
  const otherBranch = await Branch.create({
    organizationId: otherOrg._id,
    name: 'Other Branch',
    code: 'OTHER',
  });
  const otherDepartment = await Department.create({
    organizationId: otherOrg._id,
    branchId: otherBranch._id,
    name: 'Other Department',
    code: 'OTHR',
  });
  const otherService = await Service.create({
    organizationId: otherOrg._id,
    branchId: otherBranch._id,
    departmentId: otherDepartment._id,
    name: 'Other Service',
    prefix: 'OTH',
    estimatedDurationMin: 30,
    bufferTimeMin: 5,
  });
  const foreignAppointment = await Appointment.create({
    organizationId: otherOrg._id,
    branchId: otherBranch._id,
    serviceId: otherService._id,
    customerId: otherCustomer._id,
    customerName: 'John Doe',
    customerPhone: '+1-555-9013',
    appointmentDate: utcDate(1),
    timeSlot: { startTime: '09:00', endTime: '09:30' },
    status: APPOINTMENT_STATUS.BOOKED,
  });

  const response = await request(app)
    .patch(`/api/appointments/desk/${foreignAppointment._id}/confirm`)
    .set('Authorization', `Bearer ${staffToken}`);
  assert.equal(response.status, 403);
  assert.equal((await Appointment.findById(foreignAppointment._id)).status, APPOINTMENT_STATUS.BOOKED);
});
