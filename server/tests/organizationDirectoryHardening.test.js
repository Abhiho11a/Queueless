/**
 * BUG-09 regression tests — public organization directory hardening.
 *
 * The directory endpoint is unauthenticated, so it must not accept regex
 * patterns from callers (ReDoS / expensive scans), object-valued query
 * params (operator injection), or unbounded pagination.
 */

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const { Organization } = require('../src/models/Organization');
const { escapeRegExp, parseDirectoryPagination } = require('../src/services/organization.service');

let mongoServer;

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  await Organization.create([
    { name: 'A.B Graphics', slug: 'a-b-graphics', industryType: 'RETAIL', status: 'ACTIVE' },
    { name: 'AXB Studio', slug: 'axb-studio', industryType: 'RETAIL', status: 'ACTIVE' },
    { name: 'Nebula Health', slug: 'nebula-health', industryType: 'HEALTHCARE', status: 'ACTIVE' },
    { name: 'Onboarding Co', slug: 'onboarding-co', industryType: 'OTHER', status: 'ONBOARDING' },
    { name: 'Secret Suspended Org', slug: 'secret-suspended', industryType: 'RETAIL', status: 'SUSPENDED' },
  ]);
});

test.after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('BUG-09 unit: search terms are escaped to literal text', () => {
  assert.equal(escapeRegExp('A.B'), 'A\\.B');
  assert.equal(escapeRegExp('(a+)+$'), '\\(a\\+\\)\\+\\$');
  assert.equal(escapeRegExp('plain'), 'plain');
});

test('BUG-09 unit: pagination is clamped', () => {
  assert.deepEqual(parseDirectoryPagination({ page: -3, limit: 1000000 }), { page: 1, limit: 100, skip: 0 });
  assert.deepEqual(parseDirectoryPagination({ page: 'abc', limit: 'xyz' }), { page: 1, limit: 12, skip: 0 });
  assert.deepEqual(parseDirectoryPagination({ page: 2, limit: 2 }), { page: 2, limit: 2, skip: 2 });
  assert.deepEqual(parseDirectoryPagination({ page: 0, limit: 0 }), { page: 1, limit: 12, skip: 0 });
});

test('BUG-09: literal dot search does not match through regex semantics', async () => {
  const res = await request(app).get('/api/organizations').query({ search: 'A.B' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const names = res.body.data.items.map((o) => o.name);
  assert.deepEqual(names, ['A.B Graphics']);
});

test('BUG-09: crafted regex pattern is treated literally (no ReDoS surface)', async () => {
  const res = await request(app).get('/api/organizations').query({ search: '(a+)+$' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.items, []);
});

test('BUG-09: unbounded limit is clamped to 100', async () => {
  const res = await request(app).get('/api/organizations').query({ limit: 1000000 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.pagination.limit, 100);
  assert.equal(res.body.data.items.length <= 5, true);
});

test('BUG-09: invalid page/limit fall back to safe defaults', async () => {
  const res = await request(app).get('/api/organizations').query({ page: -3, limit: 'abc' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.pagination.page, 1);
  assert.equal(res.body.data.pagination.limit, 12);
});

test('BUG-09: object-valued search param is rejected (no operator injection)', async () => {
  const res = await request(app).get('/api/organizations?search%5B%24ne%5D=x');
  assert.equal(res.status, 422, JSON.stringify(res.body));
});

test('BUG-09: legitimate discovery still works (search, industry, pagination, visibility)', async () => {
  const searchRes = await request(app).get('/api/organizations').query({ search: 'nebula' });
  assert.equal(searchRes.status, 200);
  assert.deepEqual(searchRes.body.data.items.map((o) => o.slug), ['nebula-health']);

  const industryRes = await request(app).get('/api/organizations').query({ industry: 'HEALTHCARE' });
  assert.equal(industryRes.status, 200);
  assert.deepEqual(industryRes.body.data.items.map((o) => o.slug), ['nebula-health']);

  const pageRes = await request(app).get('/api/organizations').query({ page: 2, limit: 2 });
  assert.equal(pageRes.status, 200, JSON.stringify(pageRes.body));
  assert.equal(pageRes.body.data.pagination.page, 2);
  assert.equal(pageRes.body.data.pagination.limit, 2);
  assert.equal(pageRes.body.data.pagination.total, 4);

  const allRes = await request(app).get('/api/organizations');
  assert.equal(allRes.status, 200);
  const slugs = allRes.body.data.items.map((o) => o.slug);
  assert.equal(slugs.includes('secret-suspended'), false, 'suspended orgs must stay hidden');
  assert.equal(slugs.includes('onboarding-co'), true, 'onboarding orgs remain discoverable');
  assert.equal(allRes.body.data.pagination.total, 4);
});
