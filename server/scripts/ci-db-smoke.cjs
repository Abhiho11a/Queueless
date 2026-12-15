#!/usr/bin/env node
/**
 * CI diagnostic smoke test (test-only).
 * - Connects via the same TEST_DB_MODE/TEST_MONGODB_URI used by CI.
 * - Verifies CRUD.
 * - Verifies replica-set transaction commit + abort.
 * - Prints only sanitized evidence (no credentials).
 */
const mongoose = require('mongoose');
const { createTestReplSet } = require('../tests/db-helper');

const step = stage => { if (process.env.QL_TRACE) require('./ci-db-trace.cjs').snapshot(stage); };

async function main() {
  const started = Date.now();
  step('helper-start');
  // Transaction smoke requires a replica-set-capable endpoint/helper.
  if (mongoose.connection.readyState !== 0) throw new Error('Expected a fresh process');
  const db = await createTestReplSet({ dbName: 'queueless_smoke' });
  try {
    await exercise(db);
  } finally {
    step('helper-stop');
    await db.stop();
    step('helper-stopped');
  }
  if (mongoose.connection.readyState !== 0) throw new Error('Still connected');
  console.log('[smoke] cleanup ok');
  console.log('[smoke] durationMs=' + (Date.now() - started));
  console.log('[smoke] PASS');
}

async function exercise(db) {
  step('main-connect');
  await mongoose.connect(db.uri, { serverSelectionTimeoutMS: 8000 });
  step('main-connected');
  const conn = mongoose.connection;
  if (conn.name !== db.dbName) throw new Error('Wrong database');
  await conn.db.admin().ping();
  const hello = await conn.db.admin().command({ hello: 1 });
  if (!hello.setName || !hello.isWritablePrimary) throw new Error('Expected writable replica set');
  console.log('[smoke] replica set ok');
  step('crud-start');
  // CRUD
  const Smoke = mongoose.model('CiSmoke_' + Date.now(), new mongoose.Schema({ name: String, n: Number }, { timestamps: true }));
  const created = await Smoke.create({ name: 'a', n: 1 });
  const read = await Smoke.findById(created._id).lean();
  if (!read || read.name !== 'a') throw new Error('CRUD read failed');
  await Smoke.updateOne({ _id: created._id }, { $set: { n: 2 } });
  const updated = await Smoke.findById(created._id).lean();
  if (!updated || updated.n !== 2) throw new Error('CRUD update failed');
  await Smoke.deleteOne({ _id: created._id });
  const gone = await Smoke.findById(created._id).lean();
  if (gone) throw new Error('CRUD delete failed');
  console.log('[smoke] CRUD ok');
  step('crud-complete');

  // Transaction smoke (requires replica set)
  const Tx = mongoose.model('CiTx_' + Date.now(), new mongoose.Schema({ name: String }, { timestamps: true }));
  step('session-start');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Tx.create([{ name: 'committed' }], { session });
    });
    step('committed');
    const committed = await Tx.findOne({ name: 'committed' }).lean();
    if (!committed) throw new Error('transaction commit not persisted');

    try {
      await session.withTransaction(async () => {
        await Tx.create([{ name: 'aborted' }], { session });
        throw new Error('force abort');
      });
    } catch (e) {
      if (e.message !== 'force abort') throw e;
    }
    step('aborted');
    const aborted = await Tx.findOne({ name: 'aborted' }).lean();
    if (aborted) throw new Error('transaction abort leaked document');
    console.log('[smoke] TRANSACTION ok');
  } finally {
    step('endSession-start');
    await session.endSession();
    step('endSession-complete');
    console.log('[smoke] session ended');
  }
}

module.exports = main;
if (require.main === module) main().catch(err => {
  console.error('[smoke] FAIL', err.name, err.code);
  process.exitCode = 1;
});
