#!/usr/bin/env node
/**
 * Read-only inspection of the `counters` collection indexes + duplicate scan.
 * Does NOT modify anything. Usage: node scripts/inspectCounterIndexes.js
 */
require('dotenv').config();
const mongoose = require('mongoose');

const redact = (uri) => String(uri || '').replace(/(mongodb(?:\+srv)?:\/\/)([^@]+)@/i, '$1<redacted>@');

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }
  console.log('Connecting to', redact(uri));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, autoIndex: false });
  const db = mongoose.connection.db;
  const dbName = mongoose.connection.name;
  console.log('database:', dbName);

  const collections = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  console.log('collections:', collections.join(', '));

  if (!collections.includes('counters')) {
    console.log('no counters collection');
    await mongoose.disconnect();
    return;
  }

  const counters = db.collection('counters');
  const indexes = await counters.indexes();
  console.log('\n=== counters indexes ===');
  for (const ix of indexes) {
    console.log(JSON.stringify({ name: ix.name, key: ix.key, unique: !!ix.unique, partial: ix.partialFilterExpression || null, sparse: !!ix.sparse }));
  }

  const total = await counters.countDocuments();
  console.log('\ncounter documents:', total);

  const perOrg = await counters
    .aggregate([
      { $group: { _id: { organizationId: '$organizationId', name: '$name' }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 20 },
      { $project: { _id: 0, keys: '$_id', count: '$n' } },
    ])
    .toArray();
  console.log('duplicate (organizationId,name) groups:', JSON.stringify(perOrg));

  const nullNames = await counters.countDocuments({ $or: [{ name: { $exists: false } }, { name: null }, { name: '' }] });
  console.log('counters missing/empty name:', nullNames);

  const withBranch = await counters.countDocuments({ branchId: { $ne: null } });
  const withDept = await counters.countDocuments({ departmentId: { $ne: null } });
  console.log('counters with non-null branchId:', withBranch, '| non-null departmentId:', withDept);

  const legacyIndex = indexes.find((ix) => ix.name === 'branchId_1_counterNumber_1');
  console.log('\nlegacy index branchId_1_counterNumber_1 present:', !!legacyIndex);

  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('FAILED:', err && err.message ? err.message : err);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
