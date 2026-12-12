const dotenv = require('dotenv');
const path = require('path');
const net = require('net');

// Load environment variables from .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ── Environment configuration ────────────────────────────────────────────
// Secrets (JWT_SECRET) are never given an insecure production fallback.
// In production the process fails fast at startup if the variable is missing,
// so a misconfigured deployment can never run with a known default secret.

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';
const isStaging = NODE_ENV === 'staging';

const JWT_SECRET_RAW = process.env.JWT_SECRET;
const JWT_SECRET = JWT_SECRET_RAW || (isTest ? 'test_jwt_secret_queueless' : null);

// Fail safely: production AND staging require a real, strong JWT_SECRET.
// Staging must never silently run with a null or weak secret, so the guard is
// not limited to production. A 64-character minimum guards against weak/guessable
// secrets, and known template placeholders are rejected. The actual secret
// value is never logged.
const JWT_SECRET_PLACEHOLDER_RE = /<[^>]+>|\$\{[^}]+\}|your[_\- ]secret|replace[_\- ]/i;
if (isProduction || isStaging) {
  const hasSecret =
    JWT_SECRET_RAW !== undefined && JWT_SECRET_RAW !== null && String(JWT_SECRET_RAW).trim() !== '';
  if (!hasSecret) {
    throw new Error(
      '[environment] JWT_SECRET is required in ' + NODE_ENV + '. ' +
      'Set a strong secret (64+ characters) before starting the server.'
    );
  }
  const secretStr = String(JWT_SECRET_RAW);
  if (JWT_SECRET_PLACEHOLDER_RE.test(secretStr)) {
    throw new Error(
      '[environment] JWT_SECRET looks like a template placeholder in ' + NODE_ENV + '. ' +
      'Set a real secret before starting the server.'
    );
  }
  if (secretStr.length < 64) {
    throw new Error(
      '[environment] JWT_SECRET must be at least 64 characters long in ' + NODE_ENV + '. '
    );
  }
}

// Per-limiter safe upper bound (CEILING) for rate-limit caps (counts per
// window). A ceiling only constrains how high an operator may configure a
// limiter; it never changes the operational defaults below (production
// 300/30/60) and never lowers them. Its purpose is to reject absurd or
// overflowing configuration values while still admitting any realistic
// deployment. Each limiter gets its own bound because the surfaces differ in
// sensitivity and expected volume:
//   • General API  — the entire /api surface (reads, writes, frequent polling)
//     can legitimately see by far the highest per-window volume behind a shared
//     egress IP, so its ceiling is the most generous: 10,000,000.
//   • Strict (auth) — login/session endpoints: a security-sensitive surface
//     that should stay bounded, yet must comfortably admit the test-elevated
//     100000 and legitimate back-off tuning: ceiling 1,000,000.
//   • Booking        — counter/booking mutation surface: transactional and
//     moderately sensitive, same reasoning as strict: ceiling 1,000,000.
const MAX_RATE_LIMIT_API = 10000000;
const MAX_RATE_LIMIT_STRICT = 1000000;
const MAX_RATE_LIMIT_BOOKING = 1000000;

/**
 * Parse a configuration value as a strict positive integer.
 *
 * Accepts ONLY a whole-string positive integer (after trimming surrounding
 * whitespace), e.g. "300". Malformed values — non-numeric strings, partial
 * numerics such as "30abc", decimals, negatives, zero, and exponent notation —
 * are rejected. Missing (undefined/null) and empty values fall back to the
 * provided default. Values above MAX_RATE_LIMIT are rejected.
 *
 * Rejects: "30abc", "abc30", "30.5", "-30", "0", "1e5", "30abc123".
 * Accepts: positive integers within [1, MAX_RATE_LIMIT].
 */
function parsePositiveInteger(value, fallback, max) {
  if (value === undefined || value === null) return fallback;
  const trimmed = String(value).trim();
  if (trimmed === '') return fallback; // empty -> documented default
  if (!/^[1-9]\d*$/.test(trimmed)) return null; // malformed -> invalid marker
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n > max) return null; // overflow/above bound
  return n;
}

/**
 * Resolve a rate-limit cap.
 *
 * Missing/empty -> fallback (documented default). For NON-empty supplied values
 * that are malformed, out of range, or above the maximum, we fail fast at
 * startup with a descriptive error rather than silently accepting a bad value.
 * (Test mode is deliberately exempt from the tight defaults but still rejects
 * malformed explicit overrides.)
 */
function resolveRateLimit(value, fallback, max) {
  const parsed = parsePositiveInteger(value, fallback, max);
  if (parsed === null) {
    const provided = value === undefined || value === null ? '(missing)' : JSON.stringify(String(value));
    throw new Error(
      '[environment] Invalid rate-limit value ' + provided + ' — expected a positive integer ' +
      '(e.g. 300). Refusing to start with a malformed/out-of-range limit.'
    );
  }
  return parsed;
}

// ── Invitation preview protection (Phase 2.8.1) ────────────────────────────
// The raw invitation-token preview is development-only. Explicitly enabling it
// in production or staging is a hard error (a raw token could otherwise
// surface); in those environments the flag is forced OFF. Development keeps
// the previous behavior (on unless explicitly 'false').
if ((isProduction || isStaging) && process.env.INVITATION_PREVIEW_ENABLED === 'true') {
  throw new Error(
    '[environment] INVITATION_PREVIEW_ENABLED cannot be true in ' + NODE_ENV + '. ' +
    'Raw invitation-token previews are development-only; refusing to start.'
  );
}
const INVITATION_PREVIEW_ENABLED =
  !isProduction && !isStaging && process.env.INVITATION_PREVIEW_ENABLED !== 'false';

/**
 * Parse the TRUST_PROXY setting.
 *
 * Defaults to DISABLED (false) when not configured. Two safe forms are
 * accepted:
 *   - a non-negative integer hop count (e.g. "1"), or
 *   - a comma-separated list of trusted proxy IP addresses / CIDR subnets
 *     (e.g. "10.0.0.1,10.0.0.0/8").
 * Blanket trust ('true') is refused so forwarded headers are only honored from
 * the deployment's configured proxies, preventing X-Forwarded-For
 * IP-spoofing bypasses of the rate limiters.
 */
function isValidIp(ip) {
  return typeof ip === 'string' && net.isIP(ip.trim()) !== 0;
}

function isValidCidr(entry) {
  const e = entry.trim();
  const slashIdx = e.indexOf('/');
  if (slashIdx === -1) return isValidIp(e);
  const base = e.slice(0, slashIdx);
  const prefix = e.slice(slashIdx + 1);
  if (!isValidIp(base)) return false;
  if (!/^\d+$/.test(prefix)) return false;
  const bits = net.isIP(base.trim()) === 6 ? 128 : 32;
  const p = Number(prefix);
  return Number.isInteger(p) && p >= 0 && p <= bits;
}

/**
 * Parse the TRUST_PROXY setting.
 *
 * Defaults to DISABLED (false) when missing/empty/'0'/'false'. Two safe forms
 * are accepted:
 *   - a non-negative integer hop count (e.g. "1"), or
 *   - a comma-separated list of trusted proxy IP addresses / CIDR subnets
 *     (e.g. "10.0.0.1,10.0.0.0/8"), each validated as a real IP/CIDR.
 * Blanket trust ('true') and any malformed entry (bad IP, invalid CIDR,
 * '1abc', '1.5', negative) FAIL startup with a descriptive error rather than
 * silently weakening the setting.
 */
function parseTrustProxy(value) {
  if (value === undefined || value === null) return false;
  const v = String(value).trim();
  if (v === '' || v === 'false' || v === '0') return false;
  if (v.toLowerCase() === 'true') {
    throw new Error(
      '[environment] TRUST_PROXY=true (blanket trust) is not allowed. ' +
      'Configure a proxy hop count or a trusted proxy IP/CIDR list instead.'
    );
  }
  // Integer hop count (non-negative, whole-number only)
  if (/^\d+$/.test(v)) {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) {
      throw new Error('[environment] Invalid TRUST_PROXY hop count "' + v + '".');
    }
    return n === 0 ? false : n;
  }
  // Comma-separated IP/CIDR list - every entry must validate.
  const parts = v.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (parts.length === 0) return false;
  for (const part of parts) {
    if (!isValidCidr(part)) {
      throw new Error('[environment] Invalid TRUST_PROXY IP/CIDR entry "' + part + '".');
    }
  }
  return parts;
}

function parseCorsOrigins(value) {
  if (value === undefined || value === null || String(value).trim() === '') return [];
  return String(value).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

function validateAbsoluteHttpUrl(value, variableName, requireHttps = false) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) {
    throw new Error(`[environment] ${variableName} must be an absolute http:// or https:// URL.`);
  }
  let parsed;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error(`[environment] ${variableName} is not a valid URL.`);
  }
  if (!parsed.hostname) {
    throw new Error(`[environment] ${variableName} is not a valid URL.`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`[environment] ${variableName} must not contain credentials, a query, or a fragment.`);
  }
  if (requireHttps && parsed.protocol !== 'https:') {
    throw new Error(`[environment] ${variableName} must use HTTPS in ${NODE_ENV}.`);
  }
  return parsed.origin;
}

function validateMongoUri(value) {
  if (typeof value !== 'string' || !/^mongodb(?:\+srv)?:\/\//i.test(value.trim())) {
    throw new Error(
      '[environment] MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string.'
    );
  }
  return value.trim();
}

function parseJwtExpiresIn(value) {
  if (value === undefined || value === null || String(value).trim() === '') return '7d';
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (!Number.isSafeInteger(seconds) || seconds < 60) {
      throw new Error('[environment] JWT_EXPIRES_IN numeric values must be at least 60 seconds.');
    }
    return raw;
  }
  if (!/^\d+(ms|s|m|h|d|w|y)$/.test(raw)) {
    throw new Error('[environment] JWT_EXPIRES_IN must be a numeric seconds value or a duration such as 7d.');
  }
  return raw;
}

const MONGODB_URI_RAW = process.env.MONGODB_URI ||
  (isProduction || isStaging ? null : 'mongodb://localhost:27017/queueless');
if (isProduction || isStaging) {
  if (!MONGODB_URI_RAW) {
    throw new Error(
      `[environment] MONGODB_URI is required in ${NODE_ENV}.`
    );
  }
  const mongoUri = validateMongoUri(MONGODB_URI_RAW);
  if (/localhost|127\.0\.0\.1/i.test(mongoUri)) {
    throw new Error(
      `[environment] Local MongoDB URIs are not allowed in ${NODE_ENV}.`
    );
  }
}
const MONGODB_URI = MONGODB_URI_RAW ? validateMongoUri(MONGODB_URI_RAW) : null;
const JWT_EXPIRES_IN = parseJwtExpiresIn(process.env.JWT_EXPIRES_IN);

const SMTP_FIELDS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'MAILER_PROVIDER'];
const configuredSmtpFields = SMTP_FIELDS.filter((name) => {
  const value = process.env[name];
  return value !== undefined && value !== null && String(value).trim() !== '';
});
if (isProduction || isStaging) {
  if (configuredSmtpFields.length > 0 && configuredSmtpFields.length !== SMTP_FIELDS.length) {
    throw new Error(
      `[environment] SMTP configuration is partial in ${NODE_ENV}. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, and MAILER_PROVIDER together.`
    );
  }
  if (process.env.SMTP_PORT && (!/^\d+$/.test(process.env.SMTP_PORT) || Number(process.env.SMTP_PORT) < 1)) {
    throw new Error('[environment] SMTP_PORT must be a positive integer.');
  }
}

// Allowed browser origins. Staging/production use ONLY the explicitly
// configured CORS_ORIGIN list (never localhost). Development/test allow the
// localhost Vite origins plus any configured origins, so local development and
// the Playwright E2E stack keep working.
const CORS_ORIGINS = (function () {
  const configured = parseCorsOrigins(process.env.CORS_ORIGIN);
  if (isProduction || isStaging) {
    return configured.map((origin) => validateAbsoluteHttpUrl(origin, 'CORS_ORIGIN', true));
  }
  const clientUrl = validateAbsoluteHttpUrl(
    process.env.CLIENT_URL || 'http://localhost:5173',
    'CLIENT_URL'
  );
  const devOrigins = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
  ];
  const normalizedConfigured = configured.map((origin) => validateAbsoluteHttpUrl(origin, 'CORS_ORIGIN'));
  return Array.from(new Set([clientUrl].concat(devOrigins, normalizedConfigured)));
})();

if (isProduction || isStaging) {
  if (!process.env.CLIENT_URL || !String(process.env.CLIENT_URL).trim()) {
    throw new Error(`[environment] CLIENT_URL is required in ${NODE_ENV}.`);
  }
  validateAbsoluteHttpUrl(process.env.CLIENT_URL, 'CLIENT_URL', true);
  if (!CORS_ORIGINS.length) {
    throw new Error(`[environment] CORS_ORIGIN is required in ${NODE_ENV}.`);
  }
  for (const origin of CORS_ORIGINS) {
    validateAbsoluteHttpUrl(origin, 'CORS_ORIGIN');
  }
  if (/localhost|127\.0\.0\.1/i.test(process.env.CLIENT_URL)) {
    throw new Error(`[environment] Local CLIENT_URL values are not allowed in ${NODE_ENV}.`);
  }
  for (const origin of CORS_ORIGINS) {
    if (/localhost|127\.0\.0\.1/i.test(origin)) {
      throw new Error(`[environment] Local CORS_ORIGIN values are not allowed in ${NODE_ENV}.`);
    }
  }
}

module.exports = {
  NODE_ENV,
  // Fail fast on an explicitly configured but malformed port (L-12).
  PORT: (() => {
    const parsed = parsePositiveInteger(process.env.PORT, 5000, 65535);
    if (process.env.PORT !== undefined && process.env.PORT !== null && String(process.env.PORT).trim() !== '' && parsed === null) {
      throw new Error('[environment] PORT must be a valid integer between 1 and 65535.');
    }
    return parsed;
  })(),
  MONGODB_URI,
  JWT_SECRET,
  JWT_EXPIRES_IN,
  CLIENT_URL: process.env.CLIENT_URL
    ? validateAbsoluteHttpUrl(process.env.CLIENT_URL, 'CLIENT_URL', isProduction || isStaging)
    : 'http://localhost:5173',
  API_RATE_LIMIT_WINDOW_MS: parseInt(process.env.API_RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
  // General/strict/booking limiter caps resolved via the hardened parser.
  // In test mode explicit overrides are still validated (malformed values fail
  // fast) but the default is the elevated 100000 so isolated suites do not trip
  // the cap; production/dev always use the tight defaults below.
  API_RATE_LIMIT_MAX: isTest
    ? (process.env.API_RATE_LIMIT_MAX === undefined || process.env.API_RATE_LIMIT_MAX === ''
      ? 100000
      : resolveRateLimit(process.env.API_RATE_LIMIT_MAX, 100000, MAX_RATE_LIMIT_API))
    : resolveRateLimit(process.env.API_RATE_LIMIT_MAX, 300, MAX_RATE_LIMIT_API),
  STRICT_RATE_LIMIT_MAX: isTest
    ? (process.env.STRICT_RATE_LIMIT_MAX === undefined || process.env.STRICT_RATE_LIMIT_MAX === ''
      ? 100000
      : resolveRateLimit(process.env.STRICT_RATE_LIMIT_MAX, 100000, MAX_RATE_LIMIT_STRICT))
    : resolveRateLimit(process.env.STRICT_RATE_LIMIT_MAX, 30, MAX_RATE_LIMIT_STRICT),
  BOOKING_RATE_LIMIT_MAX: isTest
    ? (process.env.BOOKING_RATE_LIMIT_MAX === undefined || process.env.BOOKING_RATE_LIMIT_MAX === ''
      ? 100000
      : resolveRateLimit(process.env.BOOKING_RATE_LIMIT_MAX, 100000, MAX_RATE_LIMIT_BOOKING))
    : resolveRateLimit(process.env.BOOKING_RATE_LIMIT_MAX, 60, MAX_RATE_LIMIT_BOOKING),
  // Fail fast on explicitly configured but malformed socket timings (L-12).
  SOCKET_PING_TIMEOUT: (() => {
    const parsed = parsePositiveInteger(process.env.SOCKET_PING_TIMEOUT, 30000, 86400000);
    if (process.env.SOCKET_PING_TIMEOUT !== undefined && process.env.SOCKET_PING_TIMEOUT !== null && String(process.env.SOCKET_PING_TIMEOUT).trim() !== '' && parsed === null) {
      throw new Error('[environment] SOCKET_PING_TIMEOUT must be a valid positive integer (ms).');
    }
    return parsed;
  })(),
  SOCKET_PING_INTERVAL: (() => {
    const parsed = parsePositiveInteger(process.env.SOCKET_PING_INTERVAL, 10000, 86400000);
    if (process.env.SOCKET_PING_INTERVAL !== undefined && process.env.SOCKET_PING_INTERVAL !== null && String(process.env.SOCKET_PING_INTERVAL).trim() !== '' && parsed === null) {
      throw new Error('[environment] SOCKET_PING_INTERVAL must be a valid positive integer (ms).');
    }
    return parsed;
  })(),
  // ── Invitation delivery / engine (Phase 2.3) ────────────────────────────
  // SMTP credentials are supplied by environment/secret management. The
  // development-only preview is never enabled in staging or production.
  SMTP_HOST: process.env.SMTP_HOST || null,
  SMTP_PORT: parseInt(process.env.SMTP_PORT, 10) || 587,
  SMTP_USER: process.env.SMTP_USER || null,
  SMTP_PASS: process.env.SMTP_PASS || null,
  SMTP_FROM: process.env.SMTP_FROM || null,
  MAILER_PROVIDER: process.env.MAILER_PROVIDER || null,
  // Invitation token lifetime (hours). Default 72h (Phase 2.0 D7.2).
  INVITATION_TOKEN_TTL_HOURS: parseInt(process.env.INVITATION_TOKEN_TTL_HOURS, 10) || 72,
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),
  CORS_ORIGINS,
  INVITATION_PREVIEW_ENABLED,

  // Membership-based authorization rollout mode (Phase 2.2).
  //   LEGACY   - existing role/tenant authorization remains authoritative. The
  //             membership guard attaches scope when a membership exists but never
  //             blocks on a missing membership (pre-backfill safe default).
  //   SHADOW   - same decisions as LEGACY, but membership-based outcome is computed
  //             and logged for comparison (no behavior change).
  //   ENFORCED - membership authorization is authoritative; a missing/inactive
  //             membership or out-of-scope resource is rejected with 403.
  MEMBERSHIP_AUTH_MODE: (process.env.MEMBERSHIP_AUTH_MODE || 'LEGACY').toUpperCase(),
  isProduction,
  isTest,
  isStaging,
  parsePositiveInteger,
  resolveRateLimit,
  MAX_RATE_LIMIT_API,
  MAX_RATE_LIMIT_STRICT,
  MAX_RATE_LIMIT_BOOKING,
};
