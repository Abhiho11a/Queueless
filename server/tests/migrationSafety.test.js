const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { LOCK_PATH } = require('../scripts/migrateMemberships');

const SCRIPT_PATH = path.resolve(__dirname, '../scripts/migrateMemberships.js');

describe('migrateMemberships.js Phase 3.2 safety', () => {
  let mongod;
  let uri;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri('queueless_mig_safety');
    await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
  });

  it('dry-run creates no collections or indexes (genuinely read-only)', async () => {
    const res = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--dry-run', '--db', uri],
      { env: { ...process.env, NODE_ENV: 'test' }, encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr);
    const collections = await mongoose.connection.db.listCollections().toArray();
    assert.equal(collections.length, 0, `Expected 0 collections, got: ${collections.map((c) => c.name).join(', ')}`);
    const indexes = await Promise.all(collections.map(({ name }) =>
      mongoose.connection.db.collection(name).listIndexes().toArray()
    ));
    assert.equal(indexes.flat().length, 0, 'Expected 0 indexes to be created');
  });

  it('dry-run preserves existing documents and indexes and creates no migration records', async () => {
    const db = mongoose.connection.db;
    const userId = new mongoose.Types.ObjectId();
    const existingUser = {
      _id: userId,
      name: 'Dry-run sentinel',
      email: 'dry-run-sentinel@example.test',
      role: 'CUSTOMER',
      organizationId: null,
    };
    await db.collection('users').insertOne(existingUser);
    await db.createCollection('migrationruns');

    const beforeCollections = await db.listCollections().toArray();
    const beforeIndexes = new Map(await Promise.all(beforeCollections.map(async ({ name }) => [
      name,
      await db.collection(name).listIndexes().toArray(),
    ])));

    const res = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--dry-run', '--db', uri],
      { env: { ...process.env, NODE_ENV: 'test' }, encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr);

    assert.deepEqual(await db.collection('users').findOne({ _id: userId }), existingUser);
    assert.equal(await db.collection('migrationruns').countDocuments({}), 0);
    const afterCollections = await db.listCollections().toArray();
    assert.deepEqual(afterCollections.map(({ name }) => name).sort(), beforeCollections.map(({ name }) => name).sort());
    for (const { name } of afterCollections) {
      assert.deepEqual(await db.collection(name).listIndexes().toArray(), beforeIndexes.get(name));
    }
  });

  it('refuses concurrent --apply when migration lock is present', () => {
    fs.writeFileSync(LOCK_PATH, '999999');
    try {
      const res = spawnSync(
        process.execPath,
        [SCRIPT_PATH, '--apply', '--db', uri],
        { env: { ...process.env, NODE_ENV: 'test' }, encoding: 'utf8' }
      );
      assert.equal(res.status, 3);
      assert.match(res.stderr, /another migration is already running/i);
    } finally {
      if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
    }
  });

  it('refuses production-named database target', () => {
    const prodUri = uri.replace('queueless_mig_safety', 'queueless_prod');
    const res = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--apply', '--db', prodUri],
      { env: { ...process.env, NODE_ENV: 'test' }, encoding: 'utf8' }
    );
    assert.equal(res.status, 3);
    assert.match(res.stderr, /appears to be a production database/i);
  });
});
