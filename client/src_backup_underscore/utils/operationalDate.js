/**
 * Branch-local operational date helpers (BUG-08).
 *
 * Appointment/queue dates are YYYY-MM-DD strings in the branch's timezone.
 * Deriving "today" from the browser clock in an explicit IANA zone (falling
 * back to the browser's local zone) keeps pickers and upcoming/past filters
 * aligned with the server's branch-local operational dates. The server
 * remains authoritative for enforcement.
 */
export const getOperationalDateStr = (timeZone, instant = new Date()) => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant);
    const values = {};
    for (const part of parts) {
      if (part.type !== 'literal') values[part.type] = part.value;
    }
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    // Unknown zone: fall back to the browser-local calendar date.
    const local = new Date(instant.getTime() - instant.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }
};

/** Add calendar days to a YYYY-MM-DD string (tz-independent arithmetic). */
export const addDaysToDateStr = (dateStr, days) => {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + Number(days || 0)));
  return date.toISOString().slice(0, 10);
};
