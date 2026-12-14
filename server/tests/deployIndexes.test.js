const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');

const {
  redactUri,
  validateTargetUri,
  compareIndexDefinitions,
  findDuplicateKeys,
  defaultIndexName,
} = require('../scripts/deployIndexes');

const SCRIPT_PATH = path.resolve(__dirname, '../scripts/deployIndexes.js');

describe('deployIndexes.js safety & verification', () => {
  let stopTestDb;
  let testUri;

  before(async () => {
    const { uri, stop } = await createTestDb({ dbName: 'queueless_idx_test' });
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

  it('refuses NODE_ENV=production regardless of --force-nonprod, --apply, and --confirm', () => {
    const res = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--apply', '--confirm', '--force-nonprod', '--db', testUri],
      {
        env: { ...process.env, NODE_ENV: 'production' },
        encoding: 'utf8',
      }
    );
    assert.equal(res.status, 3);
    assert.match(res.stderr, /REFUSED: production environment detected/i);
  });

  it('refuses wrong or production-named database targets', () => {
    const prodTarget = validateTargetUri('mongodb://localhost:27017/queueless_prod', { isApply: false });
    assert.equal(prodTarget.ok, false);

    const applyNoExplicit = validateTargetUri('mongodb://localhost:27017/queueless', { isApply: true, forceNonprod: false });
    assert.equal(applyNoExplicit.ok, false);

    const isolatedTarget = validateTargetUri('mongodb://localhost:27017/queueless_isolated_test', { isApply: true });
    assert.equal(isolatedTarget.ok, true);
  });

  it('dry-run reports missing indexes without creating collections', async () => {
    const res = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--db', testUri],
      { env: { ...process.env, NODE_ENV: 'test' }, encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /missing index\(es\)/i);
    assert.doesNotMatch(res.stdout, /\bERROR:/);
    const collections = await mongoose.connection.db.listCollections().toArray();
    assert.equal(collections.length, 0, `Expected no collections, got: ${collections.map((c) => c.name).join(', ')}`);
  });

  it('redacts credentials in MongoDB URIs', () => {
    const raw = 'mongodb+srv://dbuser:SuperSecretPass!@cluster0.example.net/queueless_staging?retryWrites=true';
    const redacted = redactUri(raw);
    assert.equal(redacted.includes('SuperSecretPass'), false);
    assert.equal(redacted.includes('dbuser'), false);
    assert.match(redacted, /^mongodb\+srv:\/\/<redacted>@cluster0\.example\.net/);
  });

  it('detects option mismatches for unique, sparse, partial, TTL, and name', () => {
    const diffs1 = compareIndexDefinitions(
      { email: 1 },
      { unique: true, sparse: false },
      { key: { email: 1 }, unique: false, sparse: true, name: 'email_1' }
    );
    assert.deepEqual(diffs1.sort(), ['sparse', 'unique']);

    const diffs2 = compareIndexDefinitions(
      { queueEntryId: 1 },
      { unique: true, partialFilterExpression: { queueEntryId: { $type: 'objectId' } } },
      { key: { queueEntryId: 1 }, unique: true, name: 'wrong_name' }
    );
    assert.deepEqual(diffs2.sort(), ['name', 'partialFilterExpression']);

    const diffs3 = compareIndexDefinitions(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 },
      { key: { expiresAt: 1 }, expireAfterSeconds: 3600, name: defaultIndexName({ expiresAt: 1 }) }
    );
    assert.deepEqual(diffs3, ['expireAfterSeconds']);
  });

  it('does not report false duplicate conflicts for missing fields in sparse indexes', async () => {
    const col = mongoose.connection.db.collection('sparse_test');
    await col.insertMany([
      { name: 'a' },
      { name: 'b' },
      { name: 'c', bookingKey: null },
      { name: 'd', bookingKey: 'k1' },
    ]);
    const res = await findDuplicateKeys(col, 'SparseTest', { bookingKey: 1 }, { unique: true, sparse: true });
    assert.equal(res.error, undefined);
    assert.deepEqual(res.duplicates, []);
  });

  it('detects duplicates included by sparse compound indexes, including explicit nulls', async () => {
    const col = mongoose.connection.db.collection('sparse_compound_test');
    await col.insertMany([
      { first: 'shared', second: null },
      { first: 'shared', second: null },
      { unrelated: 'missing both indexed fields' },
    ]);
    const res = await findDuplicateKeys(
      col,
      'SparseCompoundTest',
      { first: 1, second: 1 },
      { unique: true, sparse: true }
    );
    assert.equal(res.error, undefined);
    assert.equal(res.duplicates.length, 1);
    assert.deepEqual(res.duplicates[0].keys, { first: 'shared', second: null });
    assert.equal(res.duplicates[0].count, 2);
  });

  it('detects duplicate records only when they match partialFilterExpression', async () => {
    const col = mongoose.connection.db.collection('partial_test');
    await col.insertMany([
      { email: 'a@test.com', status: 'EXPIRED' },
      { email: 'a@test.com', status: 'EXPIRED' },
      { email: 'b@test.com', status: 'PENDING' },
      { email: 'b@test.com', status: 'PENDING' },
    ]);
    const res = await findDuplicateKeys(
      col,
      'PartialTest',
      { email: 1 },
      { unique: true, partialFilterExpression: { status: 'PENDING' } }
    );
    assert.equal(res.error, undefined);
    assert.equal(res.duplicates.length, 1);
    assert.equal(res.duplicates[0].keys.email, 'b@test.com');
    assert.equal(res.duplicates[0].count, 2);
  });
});

