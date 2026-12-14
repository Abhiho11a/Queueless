const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { createTestDb } = require('./db-helper');
const User = require('../src/models/User');

let stopTestDb;

test.before(async () => {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_user_hash' });
  stopTestDb = stop;
  await mongoose.connect(uri);
});

test.after(async () => {
  await mongoose.disconnect();
  if (stopTestDb) await stopTestDb();
});

test.beforeEach(async () => {
  await User.deleteMany({});
});

test('User.create hashes password and does not store plaintext', async () => {
  const u = await User.create({ name: 'A', email: 'a@test.com', password: 'secret123' });
  const stored = await User.findById(u._id).select('+password').lean();
  assert.ok(stored.password.startsWith('$2'));
  assert.notEqual(stored.password, 'secret123');
  const ok = await bcrypt.compare('secret123', stored.password);
  assert.equal(ok, true);
});

test('comparePassword accepts correct and rejects incorrect password', async () => {
  const u = await User.create({ name: 'B', email: 'b@test.com', password: 'secret123' });
  const withPw = await User.findById(u._id).select('+password');
  assert.equal(await withPw.comparePassword('secret123'), true);
  assert.equal(await withPw.comparePassword('wrong'), false);
});

test('updating unrelated fields does not rehash password', async () => {
  const u = await User.create({ name: 'C', email: 'c@test.com', password: 'secret123' });
  const before = await User.findById(u._id).select('+password').lean();
  const doc = await User.findById(u._id).select('+password');
  doc.name = 'C2';
  await doc.save();
  const after = await User.findById(u._id).select('+password').lean();
  assert.equal(after.password, before.password);
});

test('updating password generates a new valid hash', async () => {
  const u = await User.create({ name: 'D', email: 'd@test.com', password: 'secret123' });
  const before = await User.findById(u._id).select('+password').lean();
  const doc = await User.findById(u._id).select('+password');
  doc.password = 'newpass456';
  await doc.save();
  const after = await User.findById(u._id).select('+password').lean();
  assert.notEqual(after.password, before.password);
  assert.ok(after.password.startsWith('$2'));
  const fresh = await User.findById(u._id).select('+password');
  assert.equal(await fresh.comparePassword('newpass456'), true);
  assert.equal(await fresh.comparePassword('secret123'), false);
});
