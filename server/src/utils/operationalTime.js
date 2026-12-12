/**
 * Operational (branch-local) time helpers — BUG-08.
 *
 * Queue days, token sequences, appointment slots, and check-in windows are
 * all "wall clock at the branch" concepts. They were previously derived in
 * UTC, which shifts the operational day by the branch's UTC offset (e.g. a
 * UTC+5:30 branch rolled its queue day over at 05:30 local time).
 *
 * This module is dependency-free (Intl) and is the single place that knows
 * how to: validate an IANA timezone, derive the operational YYYY-MM-DD date
 * for an instant, and convert a branch-local date+time to a UTC timestamp.
 * Branches without a configured timezone fall back to UTC, preserving the
 * pre-existing behavior for un-migrated data.
 */

const DEFAULT_TIME_ZONE = 'UTC';

const formatterCache = new Map();

const getFormatter = (timeZone) => {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
};

/** True when `timeZone` is a non-empty string naming a valid IANA zone. */
const isValidTimeZone = (timeZone) => {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return false;
  try {
    // Throws RangeError for unknown zones.
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() });
    return true;
  } catch (_) {
    return false;
  }
};

/** Coerce any stored value to a usable zone; invalid/missing becomes UTC. */
const normalizeTimeZone = (timeZone) => {
  if (typeof timeZone !== 'string' || !timeZone.trim()) return DEFAULT_TIME_ZONE;
  const candidate = timeZone.trim();
  return isValidTimeZone(candidate) ? candidate : DEFAULT_TIME_ZONE;
};

const getZonedParts = (instant, timeZone) => {
  const parts = getFormatter(normalizeTimeZone(timeZone)).formatToParts(instant);
  const values = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour) % 24,
    minute: Number(values.minute),
    second: Number(values.second),
  };
};

/** Operational YYYY-MM-DD date string for `instant` in `timeZone`. */
const getOperationalDateStr = (timeZone, instant = new Date()) => {
  const { year, month, day } = getZonedParts(instant, timeZone);
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
};

/** Hour-of-day (0-23) of `instant` in `timeZone`. */
const getZonedHour = (instant, timeZone) => getZonedParts(instant, timeZone).hour;

/**
 * Offset (zoned wall-clock-as-UTC minus the instant), in ms, for a zone.
 * Computed to whole seconds to avoid sub-second drift in the iteration below.
 */
const getTimeZoneOffsetMs = (instant, timeZone) => {
  const parts = getZonedParts(instant, timeZone);
  const wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
};

/**
 * Convert a branch-local `YYYY-MM-DD` + `HH:mm` wall time to a UTC timestamp.
 * Standard two-pass offset iteration handles DST transitions; wall times
 * inside a DST gap resolve to the first valid instant after the gap.
 */
const zonedTimeToUtcMs = (dateStr, timeStr, timeZone) => {
  const zone = normalizeTimeZone(timeZone);
  const guessMs = Date.parse(`${dateStr}T${timeStr}:00.000Z`);
  if (Number.isNaN(guessMs)) return NaN;

  let utcMs = guessMs - getTimeZoneOffsetMs(new Date(guessMs), zone);
  const secondOffset = getTimeZoneOffsetMs(new Date(utcMs), zone);
  const firstOffset = getTimeZoneOffsetMs(new Date(guessMs), zone);
  if (secondOffset !== firstOffset) {
    utcMs = guessMs - secondOffset;
  }
  return utcMs;
};

/**
 * Resolve the operational timezone configured for a branch. Returns 'UTC'
 * when the branch is missing or has no/invalid timezone, preserving legacy
 * behavior for un-migrated branches.
 */
const getBranchTimeZone = async (branchId) => {
  if (!branchId) return DEFAULT_TIME_ZONE;
  try {
    const Branch = require('../models/Branch');
    const branch = await Branch.findById(branchId).select('timezone').lean();
    return normalizeTimeZone(branch && branch.timezone);
  } catch (_) {
    return DEFAULT_TIME_ZONE;
  }
};

module.exports = {
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
  normalizeTimeZone,
  getZonedParts,
  getOperationalDateStr,
  getZonedHour,
  zonedTimeToUtcMs,
  getBranchTimeZone,
};
