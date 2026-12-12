/**
 * BUG-08 unit tests — branch-local operational time helpers.
 * Deterministic instant-based assertions (no DB, no clock mocking needed).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidTimeZone,
  normalizeTimeZone,
  getOperationalDateStr,
  getZonedHour,
  zonedTimeToUtcMs,
} = require('../src/utils/operationalTime');

test('BUG-08: operational date follows the branch timezone, not UTC', () => {
  // 2026-01-01T20:00Z is already 2026-01-02 in Asia/Kolkata (UTC+5:30)
  // but still 2026-01-01 in UTC.
  const instant = new Date('2026-01-01T20:00:00Z');
  assert.equal(getOperationalDateStr('Asia/Kolkata', instant), '2026-01-02');
  assert.equal(getOperationalDateStr('UTC', instant), '2026-01-01');

  // 2026-01-01T02:00Z is still 2025-12-31 in America/New_York (UTC-5).
  const westInstant = new Date('2026-01-01T02:00:00Z');
  assert.equal(getOperationalDateStr('America/New_York', westInstant), '2025-12-31');
});

test('BUG-08: zoned hour reflects the branch wall clock', () => {
  const instant = new Date('2026-06-15T04:30:00Z');
  assert.equal(getZonedHour(instant, 'Asia/Kolkata'), 10);
  assert.equal(getZonedHour(instant, 'UTC'), 4);
});

test('BUG-08: wall-clock slots convert to the correct UTC instant (incl. DST)', () => {
  // Asia/Kolkata has no DST: 10:00 local = 04:30Z.
  assert.equal(new Date(zonedTimeToUtcMs('2026-06-15', '10:00', 'Asia/Kolkata')).toISOString(), '2026-06-15T04:30:00.000Z');
  // America/New_York in June is EDT (UTC-4): 10:00 local = 14:00Z.
  assert.equal(new Date(zonedTimeToUtcMs('2026-06-15', '10:00', 'America/New_York')).toISOString(), '2026-06-15T14:00:00.000Z');
  // America/New_York in January is EST (UTC-5): 10:00 local = 15:00Z.
  assert.equal(new Date(zonedTimeToUtcMs('2026-01-15', '10:00', 'America/New_York')).toISOString(), '2026-01-15T15:00:00.000Z');
  // UTC is identity.
  assert.equal(new Date(zonedTimeToUtcMs('2026-01-15', '10:00', 'UTC')).toISOString(), '2026-01-15T10:00:00.000Z');
});

test('BUG-08: invalid zones are rejected by validation and normalized to UTC', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('UTC'), true);
  assert.equal(isValidTimeZone('Mars/Olympus_Mons'), false);
  assert.equal(isValidTimeZone(''), false);
  assert.equal(isValidTimeZone(null), false);
  assert.equal(isValidTimeZone(42), false);

  assert.equal(normalizeTimeZone('Asia/Kolkata'), 'Asia/Kolkata');
  assert.equal(normalizeTimeZone('bogus'), 'UTC');
  assert.equal(normalizeTimeZone(undefined), 'UTC');
  assert.equal(normalizeTimeZone(''), 'UTC');
});
