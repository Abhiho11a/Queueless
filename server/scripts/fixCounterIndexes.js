#!/usr/bin/env node
/**
 * Index repair for the simplified Organization -> Counter architecture.
 *
 * Repairs, without deleting any data:
 *   - counters:  drops the obsolete UNIQUE { branchId, counterNumber } index
 *                (the cause of "A record with this branchId already exists"),
 *                backfills names on legacy counters, and ensures the partial
 *                unique { organizationId, name } index;
 *   - queues / tokensequences:
 *                replaces strict unique { counterId, date } / { serviceId, date }
 *                indexes with partial ones so legacy (counterId: null) and
 *                counter-wise (serviceId: null) documents can coexist.
 *
 * Idempotent and safe to run repeatedly.
 *
 * Usage:
 *   node scripts/fixCounterIndexes.js            # dry-run (default)
 *   node scripts/fixCounterIndexes.js --apply    # perform the repair
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { ensureOrganizationIndexes } = require('../src/config/counterIndexes');

const redact = (uri) => String(uri || '').replace(/(mongodb(?:\+srv)?:\/\/)([^@]+)@/i, '$1<redacted>@');

async function run({ apply = false } = {}) {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  console.log(`[Indexes] connecting to ${redact(uri)}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, autoIndex: false });

  const summary = await ensureOrganizationIndexes({ apply, logger: console });

  console.log('\n[Indexes] summary:', JSON.stringify(summary, null, 2));
  if (!apply) {
    console.log('[Indexes] dry-run only — no changes written. Re-run with --apply to repair.');
  } else {
    console.log('[Indexes] repair complete.');
  }

  await mongoose.disconnect();
  return summary;
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  run({ apply }).catch(async (err) => {
    console.error('[Indexes] FAILED:', err && err.message ? err.message : err);
    try { await mongoose.disconnect(); } catch {}
    process.exit(1);
  });
}

module.exports = { run };
