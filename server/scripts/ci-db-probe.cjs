const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const helper = require('../tests/db-helper');
const trace = require('./ci-db-trace.cjs');
const step = trace.snapshot;
const probe = process.argv[2];

async function run() {
  process.env.QL_TRACE = '1';
  trace.install();
  step('imports');
  if (probe === 'A') return;
  const base = process.env.TEST_MONGODB_REPLSET_URI;
  assert.equal(process.env.TEST_DB_MODE, 'uri');
  assert.equal(base, 'mongodb://127.0.0.1:27017/queueless_diag?replicaSet=rs0');
  const uri = helper.withDbName(base, helper.makeUniqueDbName('queueless_probe'));
  if (probe === 'B') {
    const client = new (require('mongodb').MongoClient)(uri);
    try { await client.connect(); await client.db().admin().ping(); }
    finally { await client.close(); }
  } else if (probe === 'C') {
    try { await mongoose.connect(uri); await mongoose.connection.db.admin().ping(); }
    finally { await mongoose.disconnect(); }
  } else if (probe === 'D') {
    const conn = mongoose.createConnection();
    try { await conn.openUri(uri); assert.ok((await conn.db.admin().command({ hello: 1 })).setName); }
    finally { await conn.close(); }
  } else if (probe === 'E') {
    assert.ok((await helper.verifyTopology(uri, 'replset')).isWritablePrimary);
  } else if (probe === 'J') {
    await require('./ci-db-smoke.cjs')();
  } else {
    assert.ok(['F','G','H','I'].includes(probe));
    step('helper-start');
    const db = await helper.createTestReplSet({ dbName: 'queueless_probe' });
    try {
      if (probe === 'F') return;
      await mongoose.connect(db.uri);
      assert.equal(mongoose.connection.name, db.dbName);
      const col = mongoose.connection.db.collection('probe');
      if (probe === 'G') {
        step('crud-start');
        await col.insertOne({ _id: 1 });
        await col.updateOne({ _id: 1 }, { $set: { value: 2 } });
        assert.equal((await col.findOne({ _id: 1 })).value, 2);
        assert.equal((await col.deleteOne({ _id: 1 })).deletedCount, 1);
        step('crud-complete');
      } else {
        step('session-start');
        const session = await mongoose.startSession();
        try {
          step('transaction-start');
          session.startTransaction();
          await col.insertOne({ _id: 1 }, { session });
          if (probe === 'H') await session.commitTransaction();
          else await session.abortTransaction();
          step('transaction-complete');
          assert.equal(await col.countDocuments(), probe === 'H' ? 1 : 0);
        } finally {
          step('endSession-start');
          await session.endSession();
          step('endSession-complete');
        }
      }
    } finally {
      step('helper-stop');
      await db.stop();
      step('helper-stopped');
    }
  }
}
run().then(() => console.log('[probe] completed'), err => {
  console.error('[failure]', err.name, err.code || '', err.stack?.split('\n')[1]?.trim());
  process.exitCode = 1;
}).finally(trace.finish);
