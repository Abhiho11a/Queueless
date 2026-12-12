// ── Config Hardening: Trust Proxy / JWT / Invitation Preview (2.8.1) ────
// Verifies the new staging-hardening behaviors:
//   1. TRUST_PROXY parsing + Express ip semantics (direct vs trusted vs
//      spoofed forwarded headers), and that spoofing cannot bypass the
//      rate limiters.
//   2. JWT_SECRET fail-fast now applies to staging (not only production).
//   3. INVITATION_PREVIEW_ENABLED cannot be enabled in staging/production.
//
// Node's test runner executes each file in its own process, so clearing
// process.env here cannot leak into other suites.
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const request = require('supertest');
const cors = require('cors');

const LONG_SECRET = 'q'.repeat(64);
const VALID_JWT_SECRET = 'a'.repeat(64);

const ENV_PATH = require.resolve('../src/config/environment');
const LIMITER_PATH = require.resolve('../src/middleware/rateLimit.middleware');

function clearEnv() {
  delete process.env.NODE_ENV;
  delete process.env.JWT_SECRET;
  delete process.env.INVITATION_PREVIEW_ENABLED;
  delete process.env.TRUST_PROXY;
  delete process.env.API_RATE_LIMIT_MAX;
  delete process.env.STRICT_RATE_LIMIT_MAX;
  delete process.env.BOOKING_RATE_LIMIT_MAX;
  delete process.env.MONGODB_URI;
  delete process.env.CORS_ORIGIN;
  delete process.env.CLIENT_URL;
}

function reloadConfig(envOverrides) {
  clearEnv();
  Object.assign(process.env, envOverrides);
  // Block dotenv from restoring JWT_SECRET from the workspace .env file so the
  // missing-secret fail-fast tests (staging/production) actually exercise the
  // missing path. '' is falsy, so it still triggers the guard when present.
  if (!('JWT_SECRET' in process.env)) process.env.JWT_SECRET = '';
  delete require.cache[ENV_PATH];
  delete require.cache[LIMITER_PATH];
  return require(ENV_PATH);
}

// Standalone app that reports req.ip (the value express-rate-limit keys on).
function ipApp(trustProxy) {
  const app = express();
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);
  app.get('/', (req, res) => res.json({ ip: req.ip }));
  return app;
}

// ── Trust proxy parsing ────────────────────────────────────────────────────
test('TRUST_PROXY defaults to disabled (false) when not configured', () => {
  const config = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(config.TRUST_PROXY, false);
});

test('TRUST_PROXY accepts a numeric hop count', () => {
  const config = reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '1' });
  assert.equal(config.TRUST_PROXY, 1);
});

test('TRUST_PROXY accepts a trusted-proxy address list', () => {
  const config = reloadConfig({
    NODE_ENV: 'development',
    TRUST_PROXY: '10.0.0.1,10.0.0.0/8',
  });
  assert.deepEqual(config.TRUST_PROXY, ['10.0.0.1', '10.0.0.0/8']);
});

test('TRUST_PROXY refuses blanket trust (startup error)', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: 'true' }),
    /TRUST_PROXY=true \(blanket trust\) is not allowed/
  );
});

test('TRUST_PROXY empty/false/zero disable proxy trust', () => {
  assert.equal(reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '' }).TRUST_PROXY, false);
  assert.equal(reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: 'false' }).TRUST_PROXY, false);
  assert.equal(reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '0' }).TRUST_PROXY, false);
});

test('TRUST_PROXY rejects malformed hop counts and addresses', () => {
  assert.throws(() => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '1abc' }), /Invalid TRUST_PROXY/);
  assert.throws(() => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '1.5' }), /Invalid TRUST_PROXY/);
  assert.throws(() => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '-1' }), /Invalid TRUST_PROXY/);
  assert.throws(() => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '999.999.999.999' }), /Invalid TRUST_PROXY/);
  assert.throws(() => reloadConfig({ NODE_ENV: 'development', TRUST_PROXY: '10.0.0.0/99' }), /Invalid TRUST_PROXY/);
});

// ── Express trust-proxy ip semantics ───────────────────────────────────────
test('direct connection: spoofed X-Forwarded-For is ignored (real IP used)', async () => {
  const app = ipApp(false); // trust proxy disabled
  const res = await request(app).get('/').set('X-Forwarded-For', '203.0.113.99');
  assert.equal(res.status, 200);
  assert.notEqual(res.body.ip, '203.0.113.99'); // spoofed header rejected
  assert.ok(res.body.ip.endsWith('127.0.0.1')); // real socket address (IPv4-mapped)
});

test('trusted proxy (hop count 1) honors X-Forwarded-For', async () => {
  const app = ipApp(1);
  const res = await request(app).get('/').set('X-Forwarded-For', '203.0.113.99');
  assert.equal(res.status, 200);
  assert.equal(res.body.ip, '203.0.113.99');
});

test('forwarded header is ignored when the connection is not from a trusted proxy', async () => {
  const app = ipApp(['203.0.113.1']); // intended proxy IP, not the 127.0.0.1 sender
  const res = await request(app).get('/').set('X-Forwarded-For', '203.0.113.99');
  assert.equal(res.status, 200);
  assert.notEqual(res.body.ip, '203.0.113.99'); // spoofed header rejected
  assert.ok(res.body.ip.endsWith('127.0.0.1'));
});

test('forwarded header is honored only from a configured trusted proxy', async () => {
  const app = ipApp(['127.0.0.1']);
  const res = await request(app).get('/').set('X-Forwarded-For', '203.0.113.99');
  assert.equal(res.status, 200);
  assert.equal(res.body.ip, '203.0.113.99');
});

// ── Rate-limiter spoofing resistance ───────────────────────────────────────
test('rate limiter cannot be bypassed by varying X-Forwarded-For when trust proxy is off', async () => {
  reloadConfig({
    NODE_ENV: 'development',
    API_RATE_LIMIT_MAX: '2',
  });
  const { generalLimiter } = require(LIMITER_PATH);
  const app = express();
  app.use(generalLimiter);
  app.get('/', (req, res) => res.status(200).json({ ok: true }));

  await request(app).get('/').set('X-Forwarded-For', '203.0.113.99').expect(200);
  await request(app).get('/').set('X-Forwarded-For', '198.51.100.7').expect(200);
  // Third request with yet another spoofed IP is still rate-limited (same real IP).
  await request(app).get('/').set('X-Forwarded-For', '192.0.2.55').expect(429);
});

// ── JWT staging fail-fast ──────────────────────────────────────────────────
test('JWT_SECRET missing in staging fails startup fast', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'staging' }),
    /JWT_SECRET is required in staging/
  );
});

test('JWT_SECRET missing in production fails startup fast', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'production' }),
    /JWT_SECRET is required in production/
  );
});

test('valid JWT_SECRET allows staging to boot', () => {
  const config = reloadConfig({
    NODE_ENV: 'staging',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://staging.example.com/queueless',
    CLIENT_URL: 'https://staging.example.com',
    CORS_ORIGIN: 'https://staging.example.com',
  });
  assert.equal(config.isStaging, true);
  assert.equal(config.JWT_SECRET, VALID_JWT_SECRET);
});

test('JWT_SECRET shorter than 64 characters fails fast in staging', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'staging', JWT_SECRET: 'short-secret' }),
    /JWT_SECRET must be at least 64 characters long in staging/
  );
});

test('JWT_SECRET template placeholder fails fast in production', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'production', JWT_SECRET: '<your-secret>' }),
    /JWT_SECRET looks like a template placeholder in production/
  );
});

test('test and development environments do not require a JWT_SECRET', () => {
  const t = reloadConfig({ NODE_ENV: 'test' });
  assert.equal(t.isTest, true);
  const d = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(d.isStaging, false);
});

// ── Invitation preview protection ──────────────────────────────────────────
test('INVITATION_PREVIEW_ENABLED=true fails fast in staging', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'staging', JWT_SECRET: VALID_JWT_SECRET, INVITATION_PREVIEW_ENABLED: 'true' }),
    /INVITATION_PREVIEW_ENABLED cannot be true in staging/
  );
});

test('INVITATION_PREVIEW_ENABLED=true fails fast in production', () => {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET, INVITATION_PREVIEW_ENABLED: 'true' }),
    /INVITATION_PREVIEW_ENABLED cannot be true in production/
  );
});

test('invitation preview defaults off in staging and production', () => {
  const staging = reloadConfig({
    NODE_ENV: 'staging',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://staging.example.com/queueless',
    CLIENT_URL: 'https://staging.queueless.app',
    CORS_ORIGIN: 'https://staging.queueless.app',
  });
  assert.equal(staging.INVITATION_PREVIEW_ENABLED, false);
  const production = reloadConfig({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://production.example.com/queueless',
    CLIENT_URL: 'https://app.queueless.app',
    CORS_ORIGIN: 'https://app.queueless.app',
  });
  assert.equal(production.INVITATION_PREVIEW_ENABLED, false);
});

test('invitation preview stays on by default in development (preserved)', () => {
  const config = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(config.INVITATION_PREVIEW_ENABLED, true);
});

test('invitation preview can be toggled off in development', () => {
  const config = reloadConfig({ NODE_ENV: 'development', INVITATION_PREVIEW_ENABLED: 'false' });
  assert.equal(config.INVITATION_PREVIEW_ENABLED, false);
});

// ── Express CORS origin policy (2.8.1) ────────────────────────────────────────
// Verifies the real app (src/app.js) serves CORS headers from the same
// environment-scoped allowed-origin list as the config, and that unauthorized
// browser origins, localhost-in-staging, and no-Origin requests are handled
// deliberately. CORS is NOT authentication; this only proves origin
// permission, not JWT/authorization behavior.

const APP_PATH = require.resolve('../src/app');

// Reload config + rebuild the real app under a given env, so each scenario
// (dev vs staging vs production) sees its own CORS_ORIGINS.
function loadApp(envOverrides) {
  reloadConfig(envOverrides);
  delete require.cache[APP_PATH];
  return require(APP_PATH);
}

test('CORS: development allows the localhost Vite origin', async () => {
  const app = loadApp({ NODE_ENV: 'development' });
  const res = await request(app).get('/nope').set('Origin', 'http://localhost:5173');
  assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.equal(res.headers['access-control-allow-credentials'], 'true');
});

test('CORS: unauthorized browser origin receives no ACAO header (development)', async () => {
  const app = loadApp({ NODE_ENV: 'development' });
  const res = await request(app).get('/nope').set('Origin', 'https://evil.example.com');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('CORS: staging rejects localhost when only remote origin is configured', async () => {
  const app = loadApp({
    NODE_ENV: 'staging',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://staging.example.com/queueless',
    CLIENT_URL: 'https://staging.queueless.app',
    CORS_ORIGIN: 'https://staging.queueless.app',
  });
  const res = await request(app).get('/nope').set('Origin', 'http://localhost:5173');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('CORS: staging allows the explicitly configured origin and rejects others', async () => {
  const app = loadApp({
    NODE_ENV: 'staging',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://staging.example.com/queueless',
    CLIENT_URL: 'https://staging.queueless.app',
    CORS_ORIGIN: 'https://staging.queueless.app',
  });
  const allowed = await request(app).get('/nope').set('Origin', 'https://staging.queueless.app');
  assert.equal(allowed.headers['access-control-allow-origin'], 'https://staging.queueless.app');
  const rejected = await request(app).get('/nope').set('Origin', 'https://other.example.com');
  assert.equal(rejected.headers['access-control-allow-origin'], undefined);
});

test('CORS: multiple configured origins are all allowed', async () => {
  const app = loadApp({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://production.example.com/queueless',
    CLIENT_URL: 'https://app.queueless.app',
    CORS_ORIGIN: 'https://a.example.com,https://b.example.com',
  });
  for (const origin of ['https://a.example.com', 'https://b.example.com']) {
    const res = await request(app).get('/nope').set('Origin', origin);
    assert.equal(res.headers['access-control-allow-origin'], origin);
  }
  const res = await request(app).get('/nope').set('Origin', 'https://c.example.com');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('production frontend and CORS URLs normalize to origins', () => {
  const config = reloadConfig({
    NODE_ENV: 'production',
    JWT_SECRET: VALID_JWT_SECRET,
    MONGODB_URI: 'mongodb+srv://production.example.com/queueless',
    CLIENT_URL: 'https://app.queueless.app/customer/',
    CORS_ORIGIN: 'https://app.queueless.app/',
  });
  assert.equal(config.CLIENT_URL, 'https://app.queueless.app');
  assert.deepEqual(config.CORS_ORIGINS, ['https://app.queueless.app']);
});

test('production frontend origins must use HTTPS', () => {
  assert.throws(
    () => reloadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: VALID_JWT_SECRET,
      MONGODB_URI: 'mongodb+srv://production.example.com/queueless',
      CLIENT_URL: 'http://app.queueless.app',
      CORS_ORIGIN: 'http://app.queueless.app',
    }),
    /must use HTTPS in production/
  );
});

test('CORS: request without Origin header is handled without ACAO', async () => {
  const app = loadApp({ NODE_ENV: 'development' });
  const res = await request(app).get('/nope');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('CORS: OPTIONS preflight for an allowed origin returns permissive headers', async () => {
  const app = loadApp({ NODE_ENV: 'development' });
  const res = await request(app)
    .options('/nope')
    .set('Origin', 'http://localhost:5173')
    .set('Access-Control-Request-Method', 'POST');
  assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.equal(res.headers['access-control-allow-credentials'], 'true');
});
