const mongoose = require('mongoose');

/**
 * Runtime safety net for the simplified Organization -> Counter architecture.
 *
 * Two classes of legacy indexes break counter-wise operation:
 *
 *  1. counters: a previous release declared UNIQUE { branchId, counterNumber }.
 *     Counters today carry `branchId: null` (there is no branch in this
 *     architecture) and MongoDB indexes `null` as a value, so only ONE
 *     branch-less counter could exist per database. Every further create
 *     failed with E11000 "A record with this branchId already exists".
 *
 *  2. queues / tokensequences: the unique { counterId, date } and
 *     { serviceId, date } indexes were strict. Legacy service-based documents
 *     store `counterId: null` and counter-wise documents store
 *     `serviceId: null`, so both collections were effectively limited to one
 *     document of each kind per day.
 *
 * Mongoose `autoIndex` only ADDS missing indexes; it never replaces obsolete
 * ones, so an already-provisioned database keeps the broken indexes forever.
 * This module repairs them on boot, without deleting any documents:
 *   - drops the obsolete counter index,
 *   - backfills a unique name on counters that predate the schema,
 *   - (re)creates the correct PARTIAL UNIQUE indexes.
 *
 * It never deletes documents and never runs syncIndexes().
 */

const isBlank = (value) => value === undefined || value === null || String(value).trim() === '';

const uniqueName = (preferred, taken) => {
  const base = (isBlank(preferred) ? 'Counter' : String(preferred).trim()).slice(0, 90);
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base} ${suffix}`)) suffix += 1;
  const name = `${base} ${suffix}`.slice(0, 100);
  taken.add(name);
  return name;
};

const sameKey = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Index specifications that must exist after the repair. */
const COLLECTION_SPECS = [
  {
    collection: 'counters',
    drop: ['branchId_1_counterNumber_1'],
    indexes: [
      {
        key: { organizationId: 1, name: 1 },
        name: 'organizationId_1_name_1',
        partialFilterExpression: { name: { $type: 'string' } },
      },
    ],
  },
  {
    collection: 'queues',
    drop: [],
    indexes: [
      {
        key: { counterId: 1, date: 1 },
        name: 'counterId_1_date_1',
        partialFilterExpression: { counterId: { $type: 'objectId' } },
      },
      {
        key: { serviceId: 1, date: 1 },
        name: 'serviceId_1_date_1',
        partialFilterExpression: { serviceId: { $type: 'objectId' } },
      },
    ],
  },
  {
    collection: 'tokensequences',
    drop: [],
    indexes: [
      {
        key: { counterId: 1, date: 1 },
        name: 'counterId_1_date_1',
        partialFilterExpression: { counterId: { $type: 'objectId' } },
      },
      {
        key: { serviceId: 1, date: 1 },
        name: 'serviceId_1_date_1',
        partialFilterExpression: { serviceId: { $type: 'objectId' } },
      },
    ],
  },
];

const isSpecIndex = (ix, spec) =>
  Boolean(ix) &&
  sameKey(ix.key, spec.key) &&
  !!ix.unique &&
  JSON.stringify(ix.partialFilterExpression || null) === JSON.stringify(spec.partialFilterExpression);

const backfillCounterNames = async (counters, { apply, logger }) => {
  const docs = await counters
    .find(
      {},
      { projection: { organizationId: 1, name: 1, category: 1, description: 1, counterNumber: 1, status: 1 } }
    )
    .toArray();

  const takenByOrg = new Map();
  for (const doc of docs) {
    if (isBlank(doc.name)) continue;
    const key = String(doc.organizationId);
    if (!takenByOrg.has(key)) takenByOrg.set(key, new Set());
    takenByOrg.get(key).add(String(doc.name).trim());
  }

  let backfilled = 0;
  for (const doc of docs) {
    if (!isBlank(doc.name)) continue;
    const key = String(doc.organizationId);
    if (!takenByOrg.has(key)) takenByOrg.set(key, new Set());
    const name = uniqueName(doc.counterNumber, takenByOrg.get(key));
    logger.log(`[Indexes] counters ${doc._id}: backfill name="${name}"`);
    if (!apply) continue;
    const result = await counters.updateOne(
      { _id: doc._id },
      {
        $set: {
          name,
          category: isBlank(doc.category) ? 'General' : doc.category,
          description: isBlank(doc.description) ? '' : doc.description,
          status: isBlank(doc.status) ? 'ACTIVE' : doc.status,
        },
      }
    );
    backfilled += result.modifiedCount || 0;
  }
  return backfilled;
};

/**
 * @param {object}  [options]
 * @param {boolean} [options.apply=true]  When false, only report planned changes.
 * @param {object}  [options.logger=console]
 */
const ensureOrganizationIndexes = async ({ apply = true, logger = console } = {}) => {
  if (mongoose.connection.readyState !== 1) return { skipped: true };
  const db = mongoose.connection.db;
  if (!db) return { skipped: true };

  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const summary = {
    skipped: false,
    countersBackfilled: 0,
    indexesDropped: [],
    indexesCreated: [],
  };

  for (const spec of COLLECTION_SPECS) {
    if (!existing.has(spec.collection)) continue;
    const collection = db.collection(spec.collection);
    const indexes = await collection.indexes();

    if (spec.collection === 'counters') {
      summary.countersBackfilled += await backfillCounterNames(collection, { apply, logger });
    }

    for (const legacyName of spec.drop) {
      if (indexes.some((ix) => ix.name === legacyName)) {
        logger.log(`[Indexes] ${spec.collection}: dropping obsolete index ${legacyName}`);
        if (apply) await collection.dropIndex(legacyName);
        summary.indexesDropped.push(`${spec.collection}.${legacyName}`);
      }
    }

    for (const wanted of spec.indexes) {
      const current = (await collection.indexes()).find((ix) => sameKey(ix.key, wanted.key));

      if (isSpecIndex(current, wanted)) continue;

      if (current) {
        const currentName = current.name || wanted.name;
        logger.log(
          `[Indexes] ${spec.collection}: replacing index ${currentName} ` +
            `(unique=${!!current.unique}, partial=${!!current.partialFilterExpression}) with partial unique ${wanted.name}`
        );
        if (apply) await collection.dropIndex(currentName);
        summary.indexesDropped.push(`${spec.collection}.${currentName}`);
      } else {
        logger.log(`[Indexes] ${spec.collection}: creating missing partial unique ${wanted.name}`);
      }

      if (apply) {
        try {
          await collection.createIndex(wanted.key, {
            unique: true,
            name: wanted.name,
            partialFilterExpression: wanted.partialFilterExpression,
          });
          summary.indexesCreated.push(`${spec.collection}.${wanted.name}`);
        } catch (err) {
          // Duplicate data can block index creation. Never crash the server;
          // surface a clear remediation hint instead.
          logger.warn(
            `[Indexes] ${spec.collection}: could not create ${wanted.name}: ` +
              `${err && err.message ? err.message : err}`
          );
        }
      } else {
        summary.indexesCreated.push(`${spec.collection}.${wanted.name}`);
      }
    }
  }

  return summary;
};

/** Backwards-compatible alias (server boot / tests). */
const ensureCounterIndexes = ensureOrganizationIndexes;

/**
 * Boot-time wrapper: never blocks or crashes server startup.
 */
const ensureCounterIndexesSafe = async ({ logger = console } = {}) => {
  try {
    return await ensureOrganizationIndexes({ apply: true, logger });
  } catch (err) {
    logger.warn(
      `[Indexes] Automatic index repair skipped: ${err && err.message ? err.message : err}. ` +
        'Run "node scripts/fixCounterIndexes.js --apply" to repair manually.'
    );
    return { error: true };
  }
};

module.exports = {
  ensureOrganizationIndexes,
  ensureCounterIndexes,
  ensureCounterIndexesSafe,
  isSpecIndex,
  COLLECTION_SPECS,
};
