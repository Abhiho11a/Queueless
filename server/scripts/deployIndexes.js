#!/usr/bin/env node
/**
 * Phase 3.2 — MongoDB index deployment verification utility.
 *
 * Compares the indexes declared on every Mongoose schema against what actually
 * exists in the target database, flags duplicate-data conflicts that would
 * block unique index creation, detects option/name mismatches, and can apply
 * missing conflict-free indexes.
 *
 * Safety:
 *   - Default is dry-run (prints only).
 *   - Applying requires BOTH --apply and --confirm, an explicit --db <uri>,
 *     and a non-production environment.
 *   - Production (NODE_ENV=production) is ALWAYS refused regardless of flags.
 *   - Credentials in URIs are always redacted before logging.
 *   - NEVER drops indexes automatically and NEVER runs syncIndexes.
 */

const mongoose = require('mongoose');

// ── Load all models (register them with mongoose) ──────────────────────────
const modelPaths = [
  '../src/models/User',
  '../src/models/Organization',
  '../src/models/OrganizationMembership',
  '../src/models/BranchAssignment',
  '../src/models/OrganizationInvitation',
  '../src/models/AuditLog',
  '../src/models/Branch',
  '../src/models/Department',
  '../src/models/Service',
  '../src/models/Counter',
  '../src/models/QueueEntry',
  '../src/models/Appointment',
  '../src/models/SlotReservation',
  '../src/models/Queue',
  '../src/models/Notification',
  '../src/models/TokenSequence',
];

function parseArgs(argv) {
  const args = { dryRun: true, confirm: false, db: null, forceNonprod: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') args.dryRun = false;
    else if (a === '--confirm') args.confirm = true;
    else if (a === '--force-nonprod') args.forceNonprod = true;
    else if (a === '--db') args.db = argv[++i];
    else if (a.startsWith('-')) {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return args;
}

function redactUri(uri) {
  if (!uri || typeof uri !== 'string') return '<none>';
  return uri.replace(/(mongodb(?:\+srv)?:\/\/)([^@]+)@/i, '$1<redacted>@');
}

function extractDbName(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const withoutQuery = uri.split('?')[0];
  const match = withoutQuery.match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/i);
  return match ? match[1].toLowerCase() : '';
}

function validateTargetUri(uri, { isApply = false, forceNonprod = false } = {}) {
  if (!uri) {
    return { ok: false, reason: 'No database URI available (pass --db or set MONGODB_URI).' };
  }
  const dbName = extractDbName(uri);
  if (dbName === 'production' || dbName === 'prod' || /(?:^|[-_])(prod|production)(?:$|[-_])/.test(dbName)) {
    return { ok: false, reason: `Target database "${dbName}" appears to be a production database.` };
  }
  if (isApply && !forceNonprod && (dbName === 'queueless' || dbName === '')) {
    return {
      ok: false,
      reason: `Target database "${dbName || '(default)'}" looks like the default app database. Pass an explicit isolated --db <uri>.`,
    };
  }
  return { ok: true, dbName };
}

function fieldsKey(fields) {
  return JSON.stringify(fields);
}

function defaultIndexName(fields) {
  return Object.entries(fields)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}

function compareIndexDefinitions(fields, expectedOptions = {}, actualIndex) {
  const differences = [];
  if (!!actualIndex.unique !== !!expectedOptions.unique) {
    differences.push('unique');
  }
  if (!!actualIndex.sparse !== !!expectedOptions.sparse) {
    differences.push('sparse');
  }
  const expectedPartial = expectedOptions.partialFilterExpression || null;
  const actualPartial = actualIndex.partialFilterExpression || null;
  if (JSON.stringify(expectedPartial) !== JSON.stringify(actualPartial)) {
    differences.push('partialFilterExpression');
  }
  const expectedTtl = expectedOptions.expireAfterSeconds !== undefined ? expectedOptions.expireAfterSeconds : null;
  const actualTtl = actualIndex.expireAfterSeconds !== undefined ? actualIndex.expireAfterSeconds : null;
  if (expectedTtl !== actualTtl) {
    differences.push('expireAfterSeconds');
  }
  const expectedName = expectedOptions.name || defaultIndexName(fields);
  if (actualIndex.name && actualIndex.name !== expectedName) {
    differences.push('name');
  }
  return differences;
}

/**
 * Detect duplicate keys for a unique index using an aggregation.
 * Supports partial indexes (partialFilterExpression) and sparse indexes
 * (omitting documents where indexed fields are null or missing).
 */
async function findDuplicateKeys(collection, modelName, fields, options = {}) {
  const matchConditions = [];
  if (options.partialFilterExpression) {
    matchConditions.push(options.partialFilterExpression);
  }
  if (options.sparse) {
    matchConditions.push({
      $or: Object.keys(fields).map((field) => ({ [field]: { $exists: true } })),
    });
  }
  const groupKeys = {};
  for (const k of Object.keys(fields)) {
    groupKeys[k] = `$${k}`;
  }
  const pipeline = [];
  if (matchConditions.length) {
    pipeline.push({
      $match: matchConditions.length === 1 ? matchConditions[0] : { $and: matchConditions },
    });
  }
  pipeline.push(
    { $group: { _id: groupKeys, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $limit: 20 },
    { $project: { _id: 0, keys: '$_id', count: '$n' } }
  );
  try {
    const rows = await collection.aggregate(pipeline).toArray();
    return { duplicates: rows };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
}

function isProductionEnv() {
  return String(process.env.NODE_ENV || '').toLowerCase() === 'production';
}

async function run(args) {
  if (isProductionEnv()) {
    console.error('[indexes] REFUSED: production environment detected. Production is never allowed regardless of flags.');
    process.exit(3);
  }

  const config = require('../src/config/environment');
  if (config.isProduction) {
    console.error('[indexes] REFUSED: production environment detected in config. Aborting.');
    process.exit(3);
  }

  if (!args.dryRun && !args.db) {
    console.error('[indexes] REFUSED: --apply requires explicit --db <isolated-uri>.');
    process.exit(3);
  }

  const uri = args.db || config.MONGODB_URI;
  const targetCheck = validateTargetUri(uri, { isApply: !args.dryRun, forceNonprod: args.forceNonprod });
  if (!targetCheck.ok) {
    console.error(`[indexes] REFUSED: ${targetCheck.reason}`);
    process.exit(3);
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
    autoIndex: false,
    autoCreate: false,
  });

  const models = modelPaths.map((p) => {
    const mod = require(p);
    // Support both `module.exports = Model` and `module.exports = { ModelName, ... }`
    if (mod && mod.schema && mod.collection) return mod;
    const found = Object.values(mod || {}).find((v) => v && v.schema && v.collection);
    return found || mod;
  });

  const results = [];
  let totalMissing = 0;
  let totalConflicts = 0;
  let totalMismatches = 0;
  const existingCollections = new Set(
    (await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray())
      .map(({ name }) => name)
  );

  for (const Model of models) {
    const modelName = Model.modelName || Model.collection.name;
    const collection = Model.collection;
    const expected = Model.schema.indexes(); // [[fields, options], ...]
    const actual = existingCollections.has(collection.collectionName)
      ? await collection.indexes()
      : [];
    const actualByKey = new Map(actual.map((ix) => [fieldsKey(ix.key), ix]));

    const missing = [];
    const conflicts = [];
    const optionMismatches = [];

    for (const [fields, options] of expected) {
      const key = fieldsKey(fields);
      if (actualByKey.has(key)) {
        const actualIndex = actualByKey.get(key);
        const differences = compareIndexDefinitions(fields, options, actualIndex);
        if (differences.length) {
          optionMismatches.push({ fields, expected: options, actual: actualIndex, differences });
          totalMismatches += 1;
        }
        continue;
      }
      missing.push({ fields, options });
      if (options.unique) {
        const dup = await findDuplicateKeys(collection, modelName, fields, options);
        if (dup.duplicates && dup.duplicates.length) {
          conflicts.push({ fields, options, duplicates: dup.duplicates });
          totalConflicts += 1;
        } else if (dup.error) {
          conflicts.push({ fields, options, error: dup.error });
        }
      }
    }
    totalMissing += missing.length;
    results.push({
      modelName,
      missing,
      conflicts,
      optionMismatches,
      actualCount: actual.length,
      expectedCount: expected.length,
    });
  }

  // ── Output ───────────────────────────────────────────────────────────
  console.log('\n=== QueueLess index deployment verification ===');
  console.log(`mode: ${args.dryRun ? 'dry-run' : 'apply'} | target: ${redactUri(uri)}\n`);

  for (const r of results) {
    if (r.error) {
      console.log(`[${r.modelName}] ERROR: ${r.error}`);
      continue;
    }
    console.log(`## ${r.modelName} (expected=${r.expectedCount}, existing=${r.actualCount})`);
    if (!r.missing.length && !r.optionMismatches.length) {
      console.log('   all declared indexes present');
    } else {
      for (const m of r.missing) {
        console.log(
          `   MISSING ${JSON.stringify(m.fields)} ${JSON.stringify({
            unique: !!m.options.unique,
            partial: m.options.partialFilterExpression || null,
            sparse: !!m.options.sparse,
          })}`
        );
      }
      for (const om of r.optionMismatches) {
        console.log(`   OPTION MISMATCH ${JSON.stringify(om.fields)} diffs=${om.differences.join(',')}`);
      }
    }
    for (const c of r.conflicts) {
      console.log(`   CONFLICT (unique, duplicate data prevents creation) ${JSON.stringify(c.fields)}`);
      if (c.duplicates) {
        for (const d of c.duplicates.slice(0, 5)) {
          console.log(`      duplicate keys=${JSON.stringify(d.keys)} count=${d.count}`);
        }
      } else if (c.error) {
        console.log(`      scan error: ${c.error}`);
      }
    }
  }

  console.log(
    `\nsummary: ${totalMissing} missing index(es), ${totalMismatches} option mismatch(es), ${totalConflicts} conflict(s) blocking unique creation`
  );

  // ── Apply ────────────────────────────────────────────────────────────
  if (!args.dryRun) {
    if (!args.confirm) {
      console.error('\n[indexes] REFUSED: --apply requires --confirm. Aborting without changes.');
      await mongoose.disconnect();
      process.exit(3);
    }
    if (isProductionEnv() || config.isProduction) {
      console.error('\n[indexes] REFUSED: production environment detected. Aborting.');
      await mongoose.disconnect();
      process.exit(3);
    }
    let created = 0;
    for (const r of results) {
      if (r.error) continue;
      const Model = models.find((m) => (m.modelName || m.collection.name) === r.modelName);
      const conflictKeys = new Set(r.conflicts.map((c) => fieldsKey(c.fields)));
      for (const m of r.missing) {
        if (conflictKeys.has(fieldsKey(m.fields))) continue;
        await Model.collection.createIndex(m.fields, { ...m.options });
        created += 1;
        console.log(`   created ${JSON.stringify(m.fields)} on ${r.modelName}`);
      }
    }
    console.log(`\n[indexes] applied: created ${created} index(es). Conflicts left unresolved (require cleanup first).`);
  } else {
    console.log('\n[indexes] dry-run only — no indexes created or dropped.');
  }

  await mongoose.disconnect();
  return { totalMissing, totalMismatches, totalConflicts, results };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  run(args).catch((err) => {
    console.error('[indexes] FAILED:', err && err.message ? err.message : err);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  redactUri,
  extractDbName,
  validateTargetUri,
  compareIndexDefinitions,
  findDuplicateKeys,
  defaultIndexName,
  run,
};
