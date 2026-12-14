/**
 * BUG-02 regression tests — demo/super-admin credential hardening.
 *
 * Verifies that:
 *  - seeding refuses to run in production unless explicitly overridden;
 *  - the seed source contains no hardcoded known credentials;
 *  - seeded demo accounts use the configured password and force rotation;
 *  - no Super Admin with a known password is created by the seed.
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'seed-hardening-test-secret-'.padEnd(64, 'x');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');

let stopTestDb;
let seedDemoData;
let assertSeedAllowed;

test.before(async () => {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_seed_hardening' });
  stopTestDb = stop;
  process.env.MONGODB_URI = uri;
  ({ seedDemoData, assertSeedAllowed } = require('../seedData'));
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test('assertSeedAllowed refuses production by default', () => {
  assert.throws(
    () => assertSeedAllowed({ NODE_ENV: 'production' }),
    /Refusing to seed demo data in production/
  );
});

test('assertSeedAllowed permits an explicit production override', () => {
  assert.doesNotThrow(() =>
    assertSeedAllowed({ NODE_ENV: 'production', ALLOW_PRODUCTION_SEED: 'true' })
  );
});

test('assertSeedAllowed permits non-production environments', () => {
  assert.doesNotThrow(() => assertSeedAllowed({ NODE_ENV: 'development' }));
  assert.doesNotThrow(() => assertSeedAllowed({ NODE_ENV: 'test' }));
});

test('seed source contains no hardcoded demo credentials', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'seedData.js'), 'utf8');
  assert.equal(/Password123!/.test(source), false, 'seedData.js must not contain Password123!');
  assert.equal(/root@queueless\.com/.test(source), false, 'seedData.js must not create the legacy super admin email');
});

test('seed creates demo accounts with the configured password and forces rotation', async () => {
  const password = 'LocalDemoPass!234';
  await seedDemoData({ env: { ...process.env, NODE_ENV: 'test', SEED_DEMO_PASSWORD: password } });

  const User = require('../src/models/User');

  const admin = await User.findOne({ email: 'admin@queueless.com' }).select('+password');
  assert.ok(admin, 'demo org admin should be seeded');
  assert.equal(admin.mustChangePassword, true);
  assert.equal(await bcrypt.compare(password, admin.password), true);

  const staff = await User.findOne({ email: 'staff@queueless.com' }).select('+password');
  assert.ok(staff, 'demo staff should be seeded');
  assert.equal(staff.mustChangePassword, true);
  assert.equal(await bcrypt.compare(password, staff.password), true);

  const legacySuperAdmin = await User.findOne({ email: 'root@queueless.com' });
  assert.equal(legacySuperAdmin, null, 'seed must not create a known-credential Super Admin');
});

