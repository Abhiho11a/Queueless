/**
 * Staff-console active-ticket reconciliation (BUG-22).
 *
 * The console polls the waiting list and receives socket events, but the
 * ticket currently being served can also be transitioned by *another*
 * staff member/admin. Reconciling against a freshly tracked entry prevents
 * the console from showing (and acting on) a stale CALLED/IN_SERVICE ticket.
 */
export const TERMINAL_TICKET_STATUSES = ['COMPLETED', 'SKIPPED', 'NO_SHOW', 'CANCELLED'];

/**
 * Decide the next `activeEntry` state from a freshly fetched entry.
 * Returns null when the ticket is gone or terminal, the fresh entry when it
 * is still actively being served, and the current entry when no active
 * ticket is being displayed.
 */
export function reconcileActiveEntry(currentActiveEntry, latestEntry) {
  if (!currentActiveEntry) return currentActiveEntry;
  if (!latestEntry || String(latestEntry._id) !== String(currentActiveEntry._id)) return null;
  if (TERMINAL_TICKET_STATUSES.includes(latestEntry.status)) return null;
  return latestEntry;
}
