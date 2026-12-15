const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');

const { analyzeReconciliation } = require('../scripts/reconcileAppointments');

const SCRIPT_PATH = path.resolve(__dirname, '../scripts/reconcileAppointments.js');

describe('reconcileAppointments.js read-only audit', () => {
  let stopTestDb;
  let testUri;

  before(async () => {
    const { uri, stop } = await createTestDb({ dbName: 'queueless_reconcile_test' });
    stopTestDb = stop;
    testUri = uri;
    await mongoose.connect(uri);
  });

  after(async () => {
    await mongoose.disconnect();
    if (stopTestDb) await stopTestDb();
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
  });

  it('refuses NODE_ENV=production', () => {
    const res = spawnSync(process.execPath, [SCRIPT_PATH, '--db', testUri], {
      env: { ...process.env, NODE_ENV: 'production' },
      encoding: 'utf8',
    });
    assert.equal(res.status, 3);
    assert.match(res.stderr, /REFUSED: production environment detected/i);
  });

  it('identifies all 8 discrepancy categories and proposes human-review actions', () => {
    const svcId = new mongoose.Types.ObjectId();
    const idLegacy = new mongoose.Types.ObjectId();
    const idTracked = new mongoose.Types.ObjectId();
    const idTrackedMissingRef = new mongoose.Types.ObjectId();
    const idTerminal = new mongoose.Types.ObjectId();
    const idMissing = new mongoose.Types.ObjectId();

    const appointments = [
      { _id: idLegacy, serviceId: svcId, appointmentDate: '2026-12-01', timeSlot: { startTime: '09:00' }, status: 'BOOKED', capacityReservationTracked: false },
      { _id: idTracked, serviceId: svcId, appointmentDate: '2026-12-01', timeSlot: { startTime: '10:00' }, status: 'CONFIRMED', capacityReservationTracked: true },
      { _id: idTrackedMissingRef, serviceId: svcId, appointmentDate: '2026-12-01', timeSlot: { startTime: '13:00' }, status: 'BOOKED', capacityReservationTracked: true },
      { _id: idTerminal, serviceId: svcId, appointmentDate: '2026-12-01', timeSlot: { startTime: '11:00' }, status: 'CANCELLED', capacityReservationTracked: true },
    ];

    const reservations = [
      // 10:00 has 1 active tracked appointment, but reserved=2 (excessive) + missing ref
      { _id: new mongoose.Types.ObjectId(), serviceId: svcId, appointmentDate: '2026-12-01', startTime: '10:00', reserved: 2, appointmentIds: [idTracked, idMissing] },
      // 11:00 has 0 active appointments, terminal ref, reserved=1 (orphan + excessive)
      { _id: new mongoose.Types.ObjectId(), serviceId: svcId, appointmentDate: '2026-12-01', startTime: '11:00', reserved: 1, appointmentIds: [idTerminal] },
      // 12:00 duplicate slot keys
      { _id: new mongoose.Types.ObjectId(), serviceId: svcId, appointmentDate: '2026-12-01', startTime: '12:00', reserved: 0, appointmentIds: [] },
      { _id: new mongoose.Types.ObjectId(), serviceId: svcId, appointmentDate: '2026-12-01', startTime: '12:00', reserved: 0, appointmentIds: [] },
      // 13:00 count matches, but the tracked appointment is absent from the ledger.
      { _id: new mongoose.Types.ObjectId(), serviceId: svcId, appointmentDate: '2026-12-01', startTime: '13:00', reserved: 1, appointmentIds: [] },
    ];

    const report = analyzeReconciliation(appointments, reservations);
    assert.equal(report.summary.activeLegacyAppointments, 1);
    assert.equal(report.summary.trackedAppointments, 3);
    assert.equal(report.summary.missingAppointmentRefs, 1);
    assert.equal(report.summary.terminalAppointmentsReferenced, 1);
    assert.equal(report.summary.trackedAppointmentsMissingReservationRefs, 1);
    assert.equal(report.summary.duplicateSlotKeys, 1);
    assert.equal(report.summary.orphanReservations, 1);
    assert.equal(report.summary.insufficientCapacitySlots, 1); // 09:00 has no reservation doc
    assert.equal(report.summary.excessiveCapacitySlots, 2); // 10:00 and 11:00
    assert.ok(report.proposedActions.length > 0);
    assert.ok(report.proposedActions.every((a) => a.requiresHumanReview === true));
  });

  it('does not create collections or mutate data when run against an empty isolated DB', async () => {
    const res = spawnSync(process.execPath, [SCRIPT_PATH, '--db', testUri], {
      env: { ...process.env, NODE_ENV: 'test' },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stderr);
    const collections = await mongoose.connection.db.listCollections().toArray();
    assert.equal(collections.length, 0);
  });
});

