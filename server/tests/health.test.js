const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../src/app');

test('GET /api/health returns operational status', async () => {
  const res = await request(app).get('/api/health');
  
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.service, 'QueueLess API');
  assert.equal(res.body.data.status, 'healthy');
  assert.ok(res.body.data.timestamp);
});

test('GET /api/unknown-endpoint returns 404 with standard format', async () => {
  const res = await request(app).get('/api/unknown-endpoint');
  
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.ok(res.body.message.includes('Route not found'));
});

test('GET /api/health/ready reports service readiness', async () => {
  const res = await request(app).get('/api/health/ready');
  assert.ok([200, 503].includes(res.status));
  assert.equal(typeof res.body.success, 'boolean');
});
