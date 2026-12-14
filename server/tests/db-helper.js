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
const { MongoMemoryServer, MongoMemoryReplSet } = require('mongodb-memory-server');

const PRODUCTION_DB_NAME_RE = /^(production|prod|queueless_prod|atlas-prod)$/i;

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

/**
 * Create and start the test database connection.
 *
 * Returns an object with:
 *   uri            — the MongoDB connection string
 *   stop           — async function to tear down (disconnect + stop memory server)
 *   mode           — the resolved mode ('memory' | 'uri')
 *   mongoServer    — the MongoMemoryServer instance (null in URI mode)
 */
async function createTestDb({ dbName = 'queueless_test' } = {}) {
  const mode = resolveTestDbMode();
  let mongoServer = null;
  let uri;

  if (mode === TEST_DB_MODES.URI) {
    const baseUri = process.env.TEST_MONGODB_URI;
    if (!baseUri) {
      throw new Error(
        '[db-helper] TEST_DB_MODE=uri requires TEST_MONGODB_URI to be set.'
      );
    }
    if (isProductionUri(baseUri)) {
      throw new Error(
        `[db-helper] TEST_MONGODB_URI appears to target a production database: ${baseUri}. Refusing to connect.`
      );
    }
    // Use an isolated per-test database name (same isolation as memory mode).
    uri = withDbName(baseUri, dbName);
    // No memory server to manage in URI mode.
  } else {
    // Mode 1: MongoDB Memory Server (existing default behavior).
    mongoServer = await MongoMemoryServer.create();
    uri = mongoServer.getUri(dbName);
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 20000,
    connectTimeoutMS: 20000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
  });

  const stop = async () => {
    try {
      await mongoose.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    if (mongoServer) {
      try {
        await mongoServer.stop();
      } catch {
        // Ignore stop errors during teardown.
      }
    }
  };

  return { uri, stop, mode, mongoServer };
}

/**
 * Create a single-node MongoDB replica set for transaction testing.
 * Returns { uri, stop, mode, replSet } where stop disconnects mongoose and
 * stops the replica set.
 */
async function createTestReplSet({ dbName = 'queueless_test' } = {}) {
  let replSet = null;
  let uri;

  if (resolveTestDbMode() === TEST_DB_MODES.URI) {
    const baseUri = process.env.TEST_MONGODB_URI;
    if (!baseUri) {
      throw new Error(
        '[db-helper] TEST_DB_MODE=uri requires TEST_MONGODB_URI to be set.'
      );
    }
    if (isProductionUri(baseUri)) {
      throw new Error(
        `[db-helper] TEST_MONGODB_URI appears to target a production database: ${baseUri}. Refusing to connect.`
      );
    }
    uri = withDbName(baseUri, dbName);
  } else {
    replSet = new MongoMemoryReplSet({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await replSet.start();
    uri = replSet.getUri(dbName);
  }

  const connectOptions = {
    serverSelectionTimeoutMS: 30000,
    connectTimeoutMS: 30000,
    socketTimeoutMS: 60000,
    maxPoolSize: 10,
  };
  // Memory-mode replset is a single mongod process; directConnection avoids
  // replica-set discovery quirks. URI mode may point to a real replica set.
  if (replSet) connectOptions.directConnection = true;

  await mongoose.connect(uri, connectOptions);

  const stop = async () => {
    try {
      await mongoose.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    if (replSet) {
      try {
        await replSet.stop();
      } catch {
        // Ignore stop errors during teardown.
      }
    }
  };

  return { uri, stop, mode: TEST_DB_MODES.MEMORY, replSet };
}

module.exports = {
  createTestDb,
  createTestReplSet,
  resolveTestDbMode,
  TEST_DB_MODES,
  isProductionUri,
};
