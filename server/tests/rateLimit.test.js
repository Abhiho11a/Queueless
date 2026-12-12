// ── Rate-Limit Configuration & Behavior ─────────────────────────────────
// Verifies the environment-parsed limiter caps for production/test/dev and
// proves the general/strict/booking limiters return HTTP 429 once a low
// threshold is exceeded (using injected limits — the global test cap is not
// lowered to make this pass).
//
// Node's test runner executes each test file in its own process, so mutating
// process.env here cannot leak into other suites. We re-require the config
// and middleware after adjusting env so the parsed values are fresh.
const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const request = require('supertest');

const ENV_PATH = require.resolve('../src/config/environment');
const LIMITER_PATH = require.resolve('../src/middleware/rateLimit.middleware');
const VALID_JWT_SECRET = 'a'.repeat(64);

function reloadConfig(envOverrides) {
  // Reset environment overrides, then apply the ones for this scenario.
  delete process.env.NODE_ENV;
  delete process.env.API_RATE_LIMIT_MAX;
  delete process.env.STRICT_RATE_LIMIT_MAX;
  delete process.env.BOOKING_RATE_LIMIT_MAX;
  delete process.env.JWT_SECRET;
  delete process.env.MONGODB_URI;
  delete process.env.CORS_ORIGIN;
  delete process.env.CLIENT_URL;
  const resolvedOverrides = { ...envOverrides };
  if (resolvedOverrides.NODE_ENV === 'production') {
    resolvedOverrides.MONGODB_URI ||= 'mongodb+srv://production.example.com/queueless';
    resolvedOverrides.CLIENT_URL ||= 'https://app.queueless.app';
    resolvedOverrides.CORS_ORIGIN ||= 'https://app.queueless.app';
  }
  if (resolvedOverrides.NODE_ENV === 'staging') {
    resolvedOverrides.MONGODB_URI ||= 'mongodb+srv://staging.example.com/queueless';
    resolvedOverrides.CLIENT_URL ||= 'https://staging.queueless.app';
    resolvedOverrides.CORS_ORIGIN ||= 'https://staging.queueless.app';
  }
  Object.assign(process.env, resolvedOverrides);
  // Drop cached modules so they re-read the new env.
  delete require.cache[ENV_PATH];
  delete require.cache[LIMITER_PATH];
  return {
    config: require(ENV_PATH),
    limiters: require(LIMITER_PATH),
  };
}

function buildApp(limiter) {
  const app = express();
  app.use(limiter);
  app.get('/', (req, res) => res.status(200).json({ ok: true }));
  return app;
}

// ── Scenario A: production default caps ──────────────────────────────────
test('production retains the intended tight rate-limit caps', () => {
  const { config } = reloadConfig({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET });
  assert.equal(config.API_RATE_LIMIT_MAX, 300);
  assert.equal(config.STRICT_RATE_LIMIT_MAX, 30);
  assert.equal(config.BOOKING_RATE_LIMIT_MAX, 60);
  assert.equal(config.isTest, false);
});

// ── Scenario B: test caps are elevated only under NODE_ENV=test ──────────
test('test environment receives the elevated caps', () => {
  const { config } = reloadConfig({ NODE_ENV: 'test' });
  assert.equal(config.API_RATE_LIMIT_MAX, 100000);
  assert.equal(config.STRICT_RATE_LIMIT_MAX, 100000);
  assert.equal(config.BOOKING_RATE_LIMIT_MAX, 100000);
  assert.equal(config.isTest, true);
});

test('test caps do not leak into development', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(config.API_RATE_LIMIT_MAX, 300);
  assert.equal(config.STRICT_RATE_LIMIT_MAX, 30);
  assert.equal(config.BOOKING_RATE_LIMIT_MAX, 60);
  assert.equal(config.isTest, false);
});

// ── Scenario C: malformed explicit values FAIL FAST (never silently accepted) ─
// The hardened parser rejects non-empty malformed/out-of-range values by
// throwing at config load. We assert the throw for every malformed form, so a
// regression that starts accepting e.g. "30abc" as 30 is caught here.
const MALFORMED_VALUES = [
  '30abc',
  'abc30',
  '30.5',
  '-30',
  '0',
  '1e5',
  '30abc123',
  'Infinity',
  '999999999999999999999999',
  '9007199254740992',
];

test('parsePositiveInteger accepts valid values and trims whitespace', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development' });
  for (const [value, expected] of [
    ['1', 1],
    ['30', 30],
    ['100', 100],
    [' 30 ', 30],
  ]) {
    assert.equal(config.parsePositiveInteger(value, 300, config.MAX_RATE_LIMIT_API), expected);
  }
});

test('parsePositiveInteger returns the fallback for missing and empty values', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(config.parsePositiveInteger(undefined, 300, config.MAX_RATE_LIMIT_API), 300);
  assert.equal(config.parsePositiveInteger(null, 300, config.MAX_RATE_LIMIT_API), 300);
  assert.equal(config.parsePositiveInteger('', 300, config.MAX_RATE_LIMIT_API), 300);
  assert.equal(config.parsePositiveInteger('   ', 300, config.MAX_RATE_LIMIT_API), 300);
});

test('parsePositiveInteger rejects malformed, unsafe, and over-ceiling values', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development' });
  for (const value of MALFORMED_VALUES) {
    assert.equal(
      config.parsePositiveInteger(value, 300, config.MAX_RATE_LIMIT_API),
      null,
      `${value} must be rejected`
    );
  }
  assert.equal(config.parsePositiveInteger('10000001', 300, config.MAX_RATE_LIMIT_API), null);
  assert.equal(config.parsePositiveInteger('9007199254740992', 300, config.MAX_RATE_LIMIT_API), null);
});

test('parsePositiveInteger accepts minimum and per-limiter maximum boundaries', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development' });
  assert.equal(config.parsePositiveInteger('1', 300, config.MAX_RATE_LIMIT_API), 1);
  assert.equal(config.parsePositiveInteger('10000000', 300, config.MAX_RATE_LIMIT_API), 10000000);
  assert.equal(config.parsePositiveInteger('1000000', 30, config.MAX_RATE_LIMIT_STRICT), 1000000);
  assert.equal(config.parsePositiveInteger('1000000', 60, config.MAX_RATE_LIMIT_BOOKING), 1000000);
});

function expectConfigThrow(overrides) {
  assert.throws(
    () => reloadConfig({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET, ...overrides }),
    /Invalid rate-limit value/,
    'expected config load to fail fast on a malformed limit'
  );
}

test('malformed positive-integer values are rejected (fail fast) — API limit', () => {
  for (const v of MALFORMED_VALUES) {
    expectConfigThrow({ API_RATE_LIMIT_MAX: v });
  }
});

test('malformed positive-integer values are rejected (fail fast) — strict limit', () => {
  for (const v of MALFORMED_VALUES) {
    expectConfigThrow({ STRICT_RATE_LIMIT_MAX: v });
  }
});

test('malformed positive-integer values are rejected (fail fast) — booking limit', () => {
  for (const v of MALFORMED_VALUES) {
    expectConfigThrow({ BOOKING_RATE_LIMIT_MAX: v });
  }
});

test('explicit invalid production and staging configuration fails fast', () => {
  assert.throws(
    () => reloadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: VALID_JWT_SECRET,
      API_RATE_LIMIT_MAX: '30abc',
    }),
    /Invalid rate-limit value/
  );
  assert.throws(
    () => reloadConfig({
      NODE_ENV: 'staging',
      JWT_SECRET: VALID_JWT_SECRET,
      STRICT_RATE_LIMIT_MAX: '1e5',
    }),
    /Invalid rate-limit value/
  );
});

test('"30abc" is never accepted as 30 (no partial-numeric coercion)', () => {
  const { config } = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '30' });
  assert.equal(config.API_RATE_LIMIT_MAX, 30); // valid value still parses
  expectConfigThrow({ API_RATE_LIMIT_MAX: '30abc' }); // malformed throws
});

test('values above the configured maximum are rejected, not clamped', () => {
  // General API ceiling = 10,000,000
  expectConfigThrow({ API_RATE_LIMIT_MAX: '10000001' }); // > 10,000,000
  const apiBound = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '10000000' });
  assert.equal(apiBound.config.API_RATE_LIMIT_MAX, 10000000); // exactly at bound accepted

  // Strict ceiling = 1,000,000
  expectConfigThrow({ STRICT_RATE_LIMIT_MAX: '1000001' }); // > 1,000,000
  const strictBound = reloadConfig({ NODE_ENV: 'development', STRICT_RATE_LIMIT_MAX: '1000000' });
  assert.equal(strictBound.config.STRICT_RATE_LIMIT_MAX, 1000000);

  // Booking ceiling = 1,000,000
  expectConfigThrow({ BOOKING_RATE_LIMIT_MAX: '1000001' }); // > 1,000,000
  const bookingBound = reloadConfig({ NODE_ENV: 'development', BOOKING_RATE_LIMIT_MAX: '1000000' });
  assert.equal(bookingBound.config.BOOKING_RATE_LIMIT_MAX, 1000000);
});

test('per-limiter ceilings are distinct and legitimate deployments never blocked', () => {
  // General API accepts up to 10M (its ceiling), strict/booking up to 1M.
  const apiOk = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '5000000' });
  assert.equal(apiOk.config.API_RATE_LIMIT_MAX, 5000000);
  const strictOk = reloadConfig({ NODE_ENV: 'development', STRICT_RATE_LIMIT_MAX: '500000' });
  assert.equal(strictOk.config.STRICT_RATE_LIMIT_MAX, 500000);
  const bookingOk = reloadConfig({ NODE_ENV: 'development', BOOKING_RATE_LIMIT_MAX: '500000' });
  assert.equal(bookingOk.config.BOOKING_RATE_LIMIT_MAX, 500000);
});

test('test-elevated 100000 remains valid under per-limiter ceilings (100000 < every ceiling)', () => {
  // Test env uses 100000 for all three; all per-limiter ceilings exceed it.
  const { config } = reloadConfig({ NODE_ENV: 'test' });
  assert.equal(config.API_RATE_LIMIT_MAX, 100000);
  assert.equal(config.STRICT_RATE_LIMIT_MAX, 100000);
  assert.equal(config.BOOKING_RATE_LIMIT_MAX, 100000);
  // Explicit test override equal to the elevated default is still accepted.
  const explicit = reloadConfig({ NODE_ENV: 'test', API_RATE_LIMIT_MAX: '100000' });
  assert.equal(explicit.config.API_RATE_LIMIT_MAX, 100000);
});

test('whitespace is trimmed; missing and empty values fall back to defaults', () => {
  const trimmed = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '  300  ' });
  assert.equal(trimmed.config.API_RATE_LIMIT_MAX, 300);

  const missing = reloadConfig({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET });
  assert.equal(missing.config.API_RATE_LIMIT_MAX, 300);
  assert.equal(missing.config.STRICT_RATE_LIMIT_MAX, 30);
  assert.equal(missing.config.BOOKING_RATE_LIMIT_MAX, 60);

  const empty = reloadConfig({ NODE_ENV: 'production', JWT_SECRET: VALID_JWT_SECRET, API_RATE_LIMIT_MAX: '' });
  assert.equal(empty.config.API_RATE_LIMIT_MAX, 300);

  // In test mode, missing/empty still resolve to the elevated default.
  const testEmpty = reloadConfig({ NODE_ENV: 'test', API_RATE_LIMIT_MAX: '' });
  assert.equal(testEmpty.config.API_RATE_LIMIT_MAX, 100000);
});

test('valid boundary positive integers are accepted', () => {
  const low = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '1' });
  assert.equal(low.config.API_RATE_LIMIT_MAX, 1);
  const high = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '999999' });
  assert.equal(high.config.API_RATE_LIMIT_MAX, 999999);
});

// ── Scenario D: limiters actually return 429 past a low threshold ────────
test('general limiter returns 429 after exceeding a low threshold', async () => {
  const { limiters } = reloadConfig({ NODE_ENV: 'development', API_RATE_LIMIT_MAX: '2' });
  const app = buildApp(limiters.generalLimiter);

  const first = await request(app).get('/');
  assert.equal(first.status, 200);

  const second = await request(app).get('/');
  assert.equal(second.status, 200);

  const third = await request(app).get('/');
  assert.equal(third.status, 429);
  assert.equal(third.body.success, false);
});

test('strict limiter (auth surface) returns 429 after a low threshold', async () => {
  const { limiters } = reloadConfig({ NODE_ENV: 'development', STRICT_RATE_LIMIT_MAX: '2' });
  const app = buildApp(limiters.strictLimiter);

  const first = await request(app).get('/');
  assert.equal(first.status, 200);

  const second = await request(app).get('/');
  assert.equal(second.status, 200);

  const third = await request(app).get('/');
  assert.equal(third.status, 429);
});

test('booking limiter returns 429 after a low threshold', async () => {
  const { limiters } = reloadConfig({ NODE_ENV: 'development', BOOKING_RATE_LIMIT_MAX: '2' });
  const app = buildApp(limiters.bookingLimiter);

  const first = await request(app).get('/');
  assert.equal(first.status, 200);

  const second = await request(app).get('/');
  assert.equal(second.status, 200);

  const third = await request(app).get('/');
  assert.equal(third.status, 429);
});
