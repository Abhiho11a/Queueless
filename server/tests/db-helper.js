/**
 * QueueLess — Portable Test Database Helper
 *
 * Supports two mutually exclusive database initialization modes:
 *
 *   Mode 1 (default): MongoDB Memory Server — spins up an isolated in-memory
 *   MongoDB instance. Never touches production. This preserves the existing
 *   default testing behavior.
 *
 *   Mode 2 (TEST_MONGODB_URI): Connect to an explicitly configured isolated
 *   test MongoDB URI (e.g. a Linux CI MongoDB service or an isolated Atlas test
 *   cluster). Used when MongoMemoryServer cannot launch (e.g. Windows
 *   Application Control blocking mongod.exe) or when a dedicated test database
 *   is preferred.
 *
 * Production databases are explicitly rejected. Production credentials are never
 * loaded by automated test scripts.
 */

const mongoose = require('mongoose');
const trace = stage => { if (process.env.QL_TRACE) require('../scripts/ci-db-trace.cjs').snapshot(stage); };
const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');

const PRODUCTION_DB_NAME_RE = /^(production|prod|queueless_prod|atlas-prod)$/i;
const SAFE_TEST_DB_NAME_RE = /^queueless([_-]|$)/i;

function isProductionUri(uri) {
  if (!uri || typeof uri !== 'string') return false;
  try {
    const u = new URL(uri);
    // Reject localhost/127.0.0.1 as a "production" URI is not local, but these
    // are not production either. We only reject explicit production names.
    if (PRODUCTION_DB_NAME_RE.test(u.pathname.replace(/^\//, ''))) return true;
    if (/mongodb\.net.*queueless[-_]prod/i.test(uri)) return true;
  } catch {
    // Not a parseable URI; let mongoose handle the error.
  }
  return false;
}

function makeUniqueDbName(base = 'queueless_test') {
  const safeBase = String(base || 'queueless_test')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 30);
  const run = String(process.env.GITHUB_RUN_ID || process.env.CI_RUN_ID || 'local')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 12);
  const suffix = `${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${safeBase}_${run}_${suffix}`.slice(0, 63);
}

function assertSafeTestDbName(dbName) {
  if (!dbName || typeof dbName !== 'string') {
    throw new Error('[db-helper] Refusing DB operation without a test database name.');
  }
  if (PRODUCTION_DB_NAME_RE.test(dbName) || !SAFE_TEST_DB_NAME_RE.test(dbName)) {
    throw new Error(`[db-helper] Refusing unsafe/non-test database name: ${dbName}`);
  }
}

async function verifyTopology(uri, expectedTopology) {
  trace('topology-start');
  const conn = mongoose.createConnection();
  try {
    await conn.openUri(uri, { serverSelectionTimeoutMS: 8000 });
    trace('topology-connected');
    const hello = await conn.db.admin().command({ hello: 1 });
    if (expectedTopology === 'standalone') {
      if (hello.setName || hello.isreplicaset) {
        throw new Error(
          `[db-helper] Topology mismatch: expected standalone MongoDB, but endpoint is replica set "${hello.setName || 'unknown'}". Set TEST_MONGODB_STANDALONE_URI to a standalone endpoint.`
        );
      }
    } else if (expectedTopology === 'replset') {
      if (!hello.setName) {
        throw new Error(
          '[db-helper] Topology mismatch: expected MongoDB replica set, but endpoint is standalone. Set TEST_MONGODB_REPLSET_URI to a replica-set endpoint.'
        );
      }
      if (!hello.isWritablePrimary && !hello.ismaster) {
        throw new Error(
          `[db-helper] Topology mismatch: replica set "${hello.setName}" endpoint is not a writable primary.`
        );
      }
    }
    return { setName: hello.setName || null, isWritablePrimary: Boolean(hello.isWritablePrimary || hello.ismaster) };
  } finally {
    trace('topology-closing');
    await conn.destroy();
    trace('topology-closed');
  }
}
const TEST_DB_MODES = Object.freeze({
  MEMORY: 'memory',
  URI: 'uri',
});

function withDbName(uri, dbName) {
  try {
    const u = new URL(uri);
    // Preserve auth/query params; only replace the database name path.
    u.pathname = `/${encodeURIComponent(dbName)}`;
    return u.toString();
  } catch {
    // Fallback: naive replacement (should not happen for valid Mongo URIs)
    return uri.replace(/\/([^/?]*)?(\?|$)/, `/${encodeURIComponent(dbName)}$2`);
  }
}

/**
 * Resolve the test database mode from environment.
 * Defaults to MEMORY (existing behavior).
 */
function resolveTestDbMode() {
  const mode = (process.env.TEST_DB_MODE || 'memory').toLowerCase();
  if (mode === 'uri') return TEST_DB_MODES.URI;
  if (mode === 'memory') return TEST_DB_MODES.MEMORY;
  // Default: memory mode, preserving existing behavior.
  return TEST_DB_MODES.MEMORY;
}

// A suite may already have disconnected its default or independent connection.
// Never close someone else's client. Only the generated name on the supplied
// test endpoint is eligible for cleanup.
function makeStop(mode, uri, dbName, memoryServer) {
  let stopping;
  async function stop() {
    const errors = [];
    const attempt = async (label, fn) => {
      trace(label + '-start');
      try { await fn(); trace(label + '-complete'); }
      catch (error) {
        console.error('[cleanup-error]', label, error.name, error.code);
        errors.push(error);
      }
    };
    const conn = mongoose.connection;
    const target = new URL(uri);
    const owned = conn.name === dbName && conn.host === target.hostname &&
      conn.port === Number(target.port || 27017);
    if (mode === TEST_DB_MODES.URI) {
      await attempt('drop', async () => {
        assertSafeTestDbName(dbName);
        if (target.pathname !== '/' + dbName) throw new Error('Unexpected test database path');
        if (owned && conn.readyState === 1 && conn.db.databaseName === dbName) {
          await conn.dropDatabase();
          return;
        }
        const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
        try {
          await client.connect();
          await client.db(dbName).dropDatabase();
        } finally { await client.close(); }
      });
    }
    if (owned && conn.readyState !== 0) await attempt('disconnect', () => conn.close());
    if (memoryServer) await attempt('memory-stop', () => memoryServer.stop());
    if (errors.length) throw new AggregateError(errors, 'Test database cleanup failed');
  }
  return () => (stopping ||= stop());
}

/**
 * Create and start the test database connection.
 *
 * Returns an object with:
 *   uri            — the MongoDB connection string
 *   stop           — async function to tear down (disconnect + stop memory server)
 *   mode           — the resolved mode ('memory' | 'uri')
 *   mongoServer    — the MongoMemoryServer instance (null in URI mode)
 *   dbName         — the actual isolated database name used
 */
async function createTestDb({ dbName = 'queueless_test' } = {}) {
  const mode = resolveTestDbMode();
  let mongoServer = null;
  let uri;
  const actualDbName = makeUniqueDbName(dbName);

  if (mode === TEST_DB_MODES.URI) {
    const baseUri = process.env.TEST_MONGODB_STANDALONE_URI || process.env.TEST_MONGODB_URI;
    if (!baseUri) {
      throw new Error(
        '[db-helper] TEST_DB_MODE=uri requires TEST_MONGODB_URI (or TEST_MONGODB_STANDALONE_URI) to be set.'
      );
    }
    if (isProductionUri(baseUri)) {
      throw new Error(
        '[db-helper] Test MongoDB URI appears to target a production database. Refusing to connect.'
      );
    }
    // Use an isolated per-test database name (same isolation as memory mode).
    assertSafeTestDbName(actualDbName);
    uri = withDbName(baseUri, actualDbName);
    await verifyTopology(uri, 'standalone');
    // No memory server to manage in URI mode.
  } else {
    // Mode 1: MongoDB Memory Server (existing default behavior).
    mongoServer = await MongoMemoryServer.create();
    uri = mongoServer.getUri(actualDbName);
  }

  const stop = makeStop(mode, uri, actualDbName, mongoServer);
  return { uri, stop, mode, mongoServer, dbName: actualDbName };
}

/**
 * Create a single-node MongoDB replica set for transaction testing.
 * Returns { uri, stop, mode, replSet } where stop disconnects mongoose and
 * stops the replica set.
 */
async function createTestReplSet({ dbName = 'queueless_test' } = {}) {
  let replSet = null;
  let uri;
  const mode = resolveTestDbMode();
  const actualDbName = makeUniqueDbName(dbName);

  if (mode === TEST_DB_MODES.URI) {
    const baseUri = process.env.TEST_MONGODB_REPLSET_URI || process.env.TEST_MONGODB_URI;
    if (!baseUri) {
      throw new Error(
        '[db-helper] TEST_DB_MODE=uri requires TEST_MONGODB_URI (or TEST_MONGODB_REPLSET_URI) to be set.'
      );
    }
    if (isProductionUri(baseUri)) {
      throw new Error(
        '[db-helper] Test MongoDB URI appears to target a production database. Refusing to connect.'
      );
    }
    assertSafeTestDbName(actualDbName);
    uri = withDbName(baseUri, actualDbName);
    await verifyTopology(uri, 'replset');
  } else {
    replSet = new MongoMemoryReplSet({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await replSet.start();
    uri = replSet.getUri(actualDbName);
  }

  const stop = makeStop(mode, uri, actualDbName, replSet);
  return { uri, stop, mode, replSet, dbName: actualDbName };
}

module.exports = {
  createTestDb,
  createTestReplSet,
  resolveTestDbMode,
  TEST_DB_MODES,
  isProductionUri,
  withDbName,
  makeUniqueDbName,
  assertSafeTestDbName,
  verifyTopology,
};
