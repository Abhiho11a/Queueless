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
  const db = await createTestReplSet({ dbName: `ci_smoke_${Date.now()}` });
  if (mongoose.connection.readyState !== 1) {
    step('main-connect');
    await mongoose.connect(db.uri, {
      serverSelectionTimeoutMS: 20000,
      connectTimeoutMS: 20000,
    });
  }
  console.log('[smoke] connected mode=' + db.mode);
  console.log('[smoke] mongoose.readyState=' + mongoose.connection.readyState);
  console.log('[smoke] dbName=' + mongoose.connection.name);

  const admin = mongoose.connection.db.admin();
  const ping = await admin.ping();
  console.log('[smoke] ping=' + JSON.stringify(ping));

  let hello = null;
  try {
    hello = await mongoose.connection.db.command({ hello: 1 });
  } catch (e) {
    hello = { error: e.message };
  }
  const helloSummary = {
    ok: hello.ok,
    isWritablePrimary: hello.isWritablePrimary,
    secondary: hello.secondary,
    setName: hello.setName,
    hosts: hello.hosts,
    primary: hello.primary,
    me: hello.me,
    msg: hello.msg,
    error: hello.error,
  };
  console.log('[smoke] hello=' + JSON.stringify(helloSummary));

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
  }

  step('helper-stop');
  await db.stop();
  step('helper-stopped');
  console.log('[smoke] disconnected');
  console.log('[smoke] durationMs=' + (Date.now() - started));

  // Diagnostic: surface any handles keeping the process alive (do NOT force-exit).
  const handles = process._getActiveHandles().map((h) => {
    const name = h && h.constructor ? h.constructor.name : typeof h;
    const fd = (h && typeof h.fd === 'number') ? h.fd : undefined;
    return fd === undefined ? name : `${name}(fd=${fd})`;
  });
  const reqs = process._getActiveRequests().map((r) => (r && r.constructor ? r.constructor.name : typeof r));
  const conns = (mongoose.connections || []).map((c) => ({ readyState: c.readyState, name: c.name || null }));
  console.log('[smoke] mongooseConnections=' + JSON.stringify(conns));
  console.log('[smoke] activeHandles=' + JSON.stringify(handles));
  console.log('[smoke] activeRequests=' + JSON.stringify(reqs));
  console.log('[smoke] PASS');
}

module.exports = main;
if (require.main === module) main().catch(err => {
  console.error('[smoke] FAIL', err.name, err.code);
  process.exitCode = 1;
});
