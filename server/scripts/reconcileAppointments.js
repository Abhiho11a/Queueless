#!/usr/bin/env node
/**
 * Phase 3.2 — Read-only appointment reservation reconciliation utility.
 *
 * Scans Appointment and SlotReservation collections on an isolated/staging
 * database and produces a read-only reconciliation report plus proposed
 * remediation actions for human review.
 *
 * Safety:
 *   - Strictly READ-ONLY: connects with autoIndex: false, autoCreate: false
 *     and never performs any write, update, or delete.
 *   - Refuses NODE_ENV=production and production-named databases.
 *   - Redacts credentials in URI logs.
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const ACTIVE_STATUSES = new Set(['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'IN_QUEUE']);
const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'NO_SHOW']);

function redactUri(uri) {
  if (!uri || typeof uri !== 'string') return '<none>';
  return uri.replace(/(mongodb(?:\+srv)?:\/\/)([^@]+)@/i, '$1<redacted>@');
}

function parseArgs(argv) {
  const args = { db: null, report: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--db') args.db = argv[++i];
    else if (a === '--report') args.report = argv[++i];
    else if (a.startsWith('-')) throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

function slotKey(serviceId, appointmentDate, startTime) {
  return `${String(serviceId)}|${String(appointmentDate)}|${String(startTime)}`;
}

/**
 * Pure reconciliation analyzer over in-memory appointment & reservation arrays.
 */
function analyzeReconciliation(appointments, reservations) {
  const apptById = new Map(appointments.map((a) => [String(a._id), a]));
  const reservationSlotsByAppointmentId = new Map();
  const activeLegacyAppointments = [];
  const trackedAppointments = [];
  const activeCountBySlot = new Map();

  for (const a of appointments) {
    const isActive = ACTIVE_STATUSES.has(a.status);
    const isTracked = a.capacityReservationTracked === true;
    if (isTracked) trackedAppointments.push(String(a._id));
    if (isActive && !isTracked) activeLegacyAppointments.push(String(a._id));
    if (isActive) {
      const key = slotKey(a.serviceId, a.appointmentDate, a.timeSlot && a.timeSlot.startTime);
      activeCountBySlot.set(key, (activeCountBySlot.get(key) || 0) + 1);
    }
  }

  const reservationsBySlot = new Map();
  for (const r of reservations) {
    const key = slotKey(r.serviceId, r.appointmentDate, r.startTime);
    if (!reservationsBySlot.has(key)) reservationsBySlot.set(key, []);
    reservationsBySlot.get(key).push(r);
    for (const appointmentId of r.appointmentIds || []) {
      const id = String(appointmentId);
      if (!reservationSlotsByAppointmentId.has(id)) reservationSlotsByAppointmentId.set(id, []);
      reservationSlotsByAppointmentId.get(id).push(key);
    }
  }

  const duplicateSlotKeys = [];
  const missingAppointmentRefs = [];
  const trackedAppointmentsMissingReservationRefs = [];
  const terminalAppointmentsReferenced = [];
  const counterMismatches = [];
  const orphanReservations = [];
  const insufficientCapacitySlots = [];
  const excessiveCapacitySlots = [];
  const proposedActions = [];

  for (const [key, docs] of reservationsBySlot.entries()) {
    if (docs.length > 1) {
      duplicateSlotKeys.push({ slotKey: key, count: docs.length, reservationIds: docs.map((d) => String(d._id)) });
      proposedActions.push({
        action: 'MERGE_DUPLICATE_SLOT_RESERVATIONS',
        slotKey: key,
        reservationIds: docs.map((d) => String(d._id)),
        requiresHumanReview: true,
      });
    }

    const activeCount = activeCountBySlot.get(key) || 0;
    const totalReserved = docs.reduce((sum, d) => sum + (Number(d.reserved) || 0), 0);

    for (const r of docs) {
      const ids = Array.isArray(r.appointmentIds) ? r.appointmentIds : [];
      for (const rawId of ids) {
        const idStr = String(rawId);
        const appt = apptById.get(idStr);
        if (!appt) {
          missingAppointmentRefs.push({ reservationId: String(r._id), slotKey: key, appointmentId: idStr });
          proposedActions.push({
            action: 'REMOVE_MISSING_APPOINTMENT_REF',
            reservationId: String(r._id),
            slotKey: key,
            appointmentId: idStr,
            requiresHumanReview: true,
          });
        } else if (TERMINAL_STATUSES.has(appt.status)) {
          terminalAppointmentsReferenced.push({
            reservationId: String(r._id),
            slotKey: key,
            appointmentId: idStr,
            status: appt.status,
          });
          proposedActions.push({
            action: 'REMOVE_TERMINAL_APPOINTMENT_REF',
            reservationId: String(r._id),
            slotKey: key,
            appointmentId: idStr,
            status: appt.status,
            requiresHumanReview: true,
          });
        }
      }
    }

    if (activeCount === 0 && totalReserved > 0) {
      orphanReservations.push({ slotKey: key, reserved: totalReserved, reservationIds: docs.map((d) => String(d._id)) });
    }

    if (totalReserved !== activeCount) {
      counterMismatches.push({ slotKey: key, reserved: totalReserved, activeAppointments: activeCount });
      if (totalReserved < activeCount) {
        insufficientCapacitySlots.push({ slotKey: key, reserved: totalReserved, activeAppointments: activeCount });
      } else {
        excessiveCapacitySlots.push({ slotKey: key, reserved: totalReserved, activeAppointments: activeCount });
      }
      proposedActions.push({
        action: 'ADJUST_RESERVED_COUNTER',
        slotKey: key,
        fromReserved: totalReserved,
        toReserved: activeCount,
        requiresHumanReview: true,
      });
    }
  }

  for (const [key, activeCount] of activeCountBySlot.entries()) {
    if (!reservationsBySlot.has(key) && activeCount > 0) {
      counterMismatches.push({ slotKey: key, reserved: 0, activeAppointments: activeCount });
      insufficientCapacitySlots.push({ slotKey: key, reserved: 0, activeAppointments: activeCount });
      proposedActions.push({
        action: 'CREATE_MISSING_RESERVATION',
        slotKey: key,
        toReserved: activeCount,
        requiresHumanReview: true,
      });
    }
  }

  for (const appointment of appointments) {
    if (!ACTIVE_STATUSES.has(appointment.status) || appointment.capacityReservationTracked !== true) continue;
    const expectedSlotKey = slotKey(
      appointment.serviceId,
      appointment.appointmentDate,
      appointment.timeSlot && appointment.timeSlot.startTime
    );
    const referencedSlotKeys = reservationSlotsByAppointmentId.get(String(appointment._id)) || [];
    if (!referencedSlotKeys.includes(expectedSlotKey)) {
      const finding = {
        appointmentId: String(appointment._id),
        slotKey: expectedSlotKey,
        referencedSlotKeys,
      };
      trackedAppointmentsMissingReservationRefs.push(finding);
      proposedActions.push({
        action: 'ADD_TRACKED_APPOINTMENT_REF',
        ...finding,
        requiresHumanReview: true,
      });
    }
  }

  return {
    summary: {
      totalAppointments: appointments.length,
      activeLegacyAppointments: activeLegacyAppointments.length,
      trackedAppointments: trackedAppointments.length,
      trackedAppointmentsMissingReservationRefs: trackedAppointmentsMissingReservationRefs.length,
      totalReservations: reservations.length,
      counterMismatches: counterMismatches.length,
      missingAppointmentRefs: missingAppointmentRefs.length,
      terminalAppointmentsReferenced: terminalAppointmentsReferenced.length,
      duplicateSlotKeys: duplicateSlotKeys.length,
      orphanReservations: orphanReservations.length,
      insufficientCapacitySlots: insufficientCapacitySlots.length,
      excessiveCapacitySlots: excessiveCapacitySlots.length,
      proposedActionsCount: proposedActions.length,
    },
    findings: {
      activeLegacyAppointments,
      trackedAppointments,
      trackedAppointmentsMissingReservationRefs,
      counterMismatches,
      missingAppointmentRefs,
      terminalAppointmentsReferenced,
      duplicateSlotKeys,
      orphanReservations,
      insufficientCapacitySlots,
      excessiveCapacitySlots,
    },
    proposedActions,
  };
}

async function run(args) {
  if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    console.error('[reconcile] REFUSED: production environment detected.');
    process.exit(3);
  }
  const config = require('../src/config/environment');
  if (config.isProduction) {
    console.error('[reconcile] REFUSED: production environment detected in config.');
    process.exit(3);
  }
  const uri = args.db || config.MONGODB_URI;
  if (!uri) {
    console.error('[reconcile] REFUSED: no database URI available (pass --db or set MONGODB_URI).');
    process.exit(3);
  }
  const dbNameMatch = uri.split('?')[0].match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/i);
  const targetDbName = dbNameMatch ? dbNameMatch[1].toLowerCase() : '';
  if (targetDbName === 'production' || targetDbName === 'prod' || /(?:^|[-_])(prod|production)(?:$|[-_])/.test(targetDbName)) {
    console.error(`[reconcile] REFUSED: target database "${targetDbName}" appears to be a production database.`);
    process.exit(3);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, autoIndex: false, autoCreate: false });
  try {
    const db = mongoose.connection.db;
    const appointments = await db.collection('appointments').find({}).toArray();
    const reservations = await db.collection('slotreservations').find({}).toArray();
    const report = analyzeReconciliation(appointments, reservations);

    console.log('\n=== QueueLess appointment reservation reconciliation (READ-ONLY) ===');
    console.log(`target: ${redactUri(uri)}`);
    console.log(JSON.stringify(report.summary, null, 2));

    if (args.report) {
      fs.writeFileSync(path.resolve(args.report), JSON.stringify(report, null, 2));
      console.log(`report written to ${args.report}`);
    }
    return report;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  run(args).catch((err) => {
    console.error('[reconcile] FAILED:', err && err.message ? err.message : err);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  redactUri,
  analyzeReconciliation,
  run,
};
