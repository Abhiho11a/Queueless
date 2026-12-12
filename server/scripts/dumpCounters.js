#!/usr/bin/env node
/** Read-only dump of counter documents (no secrets). */
require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000, autoIndex: false });
  const counters = mongoose.connection.db.collection('counters');
  const docs = await counters
    .find({}, { projection: { _id: 1, organizationId: 1, name: 1, category: 1, branchId: 1, departmentId: 1, counterNumber: 1, status: 1, createdAt: 1 } })
    .sort({ organizationId: 1, createdAt: 1 })
    .toArray();
  console.log(JSON.stringify(docs, null, 2));
  await mongoose.disconnect();
})().catch(async (e) => { console.error(e); try { await mongoose.disconnect(); } catch {} process.exit(1); });
