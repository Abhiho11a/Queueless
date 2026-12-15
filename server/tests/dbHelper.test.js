const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const mongoose = require('mongoose');
const path = require('node:path');

const {
  createTestDb,
  createTestReplSet,
  makeUniqueDbName,
  withDbName,
  assertSafeTestDbName,
  isProductionUri,
  verifyTopology,
} = require('./db-helper');

describe('db-helper.js isolation & topology verification', () => {
  it('generates unique database names for repeated runs and concurrent calls', () => {
    const a = makeUniqueDbName('queueless_suite');
    const b = makeUniqueDbName('queueless_suite');
    assert.notEqual(a, b);
    assert.ok(a.startsWith('queueless_suite_'));
    assert.ok(b.startsWith('queueless_suite_'));
  });

  it('preserves URI query parameters and auth when replacing dbName', () => {
    const raw = 'mongodb://user:pass@localhost:27017/old_db?retryWrites=true&w=majority';
    const updated = withDbName(raw, 'queueless_iso_1');
    const parsed = new URL(updated);
    assert.equal(parsed.pathname, '/queueless_iso_1');
    assert.equal(parsed.searchParams.get('retryWrites'), 'true');
    assert.equal(parsed.searchParams.get('w'), 'majority');
    assert.equal(parsed.username, 'user');
  });

  it('rejects unsafe/production database names and URIs', () => {
    assert.equal(isProductionUri('mongodb://localhost:27017/production'), true);
    assert.equal(isProductionUri('mongodb://localhost:27017/queueless_prod'), true);
    assert.equal(isProductionUri('mongodb://localhost:27017/queueless_test_1'), false);

    assert.throws(() => assertSafeTestDbName('production'), /Refusing unsafe/);
    assert.throws(() => assertSafeTestDbName('other_db'), /Refusing unsafe/);
    assert.doesNotThrow(() => assertSafeTestDbName('queueless_test_123'));
  });

  it('allows two independent databases to insert identical unique-index values without collision', async () => {
    const db1 = await createTestDb({ dbName: 'queueless_iso_a' });
    const db2 = await createTestDb({ dbName: 'queueless_iso_b' });
    try {
      const conn1 = await mongoose.createConnection(db1.uri).asPromise();
      const conn2 = await mongoose.createConnection(db2.uri).asPromise();
      try {
        await conn1.db.collection('items').createIndex({ code: 1 }, { unique: true });
        await conn2.db.collection('items').createIndex({ code: 1 }, { unique: true });
        await conn1.db.collection('items').insertOne({ code: 'SAME_KEY' });
        await conn2.db.collection('items').insertOne({ code: 'SAME_KEY' });
        assert.equal(await conn1.db.collection('items').countDocuments({}), 1);
        assert.equal(await conn2.db.collection('items').countDocuments({}), 1);
      } finally {
        await conn1.close();
        await conn2.close();
      }
    } finally {
      await db1.stop();
      await db2.stop();
    }
  });

  it('propagates isolated database name to subprocesses', async () => {
    const db = await createTestDb({ dbName: 'queueless_subproc' });
    try {
      const res = spawnSync(
        process.execPath,
        ['-e', 'console.log(new URL(process.env.TEST_SUB_URI).pathname.slice(1))'],
        { env: { ...process.env, TEST_SUB_URI: db.uri }, encoding: 'utf8' }
      );
      assert.equal(res.status, 0);
      assert.equal(res.stdout.trim(), db.dbName);
    } finally {
      await db.stop();
    }
  });

  it('verifies standalone vs replica-set topology via MongoDB hello', async () => {
    const standalone = await createTestDb({ dbName: 'queueless_topo_sa' });
    try {
      const saInfo = await verifyTopology(standalone.uri, 'standalone');
      assert.equal(saInfo.setName, null);
      await assert.rejects(
        () => verifyTopology(standalone.uri, 'replset'),
        /Topology mismatch: expected MongoDB replica set/
      );
    } finally {
      await standalone.stop();
    }

    const repl = await createTestReplSet({ dbName: 'queueless_topo_rs' });
    try {
      const rsInfo = await verifyTopology(repl.uri, 'replset');
      assert.ok(rsInfo.setName);
      assert.equal(rsInfo.isWritablePrimary, true);
      await assert.rejects(
        () => verifyTopology(repl.uri, 'standalone'),
        /Topology mismatch: expected standalone MongoDB/
      );
    } finally {
      await repl.stop();
    }
  });
});

describe('smoke process termination', () => {
  it('exits naturally after CRUD, commit, abort and cleanup', () => {
    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/ci-db-smoke.cjs')], {
      encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL'
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    assert.equal(result.status, 0, result.stderr);
    for (const marker of ['replica set ok', 'CRUD ok', 'TRANSACTION ok', 'session ended', 'cleanup ok', 'PASS']) {
      assert.ok(result.stdout.includes('[smoke] ' + marker), marker);
    }
  });
});
