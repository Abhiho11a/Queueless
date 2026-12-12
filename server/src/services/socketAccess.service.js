/**
 * Centralized Socket.IO subscription revocation (Phase 2.7 security closure).
 *
 * Problem: private-room joins are authorized at join time only. A socket whose
 * membership, branch-assignment, or organization authorization is later revoked
 * stays joined and keeps receiving protected broadcasts (e.g. queue state
 * changes on a counter room).
 *
 * This service closes that gap WITHOUT introducing a second permission system:
 * it re-uses the existing `canJoinRoom` authorization (socketScope.service),
 * which revalidates membership/assignment/organization state against the live
 * database on every call. Any subscription that is no longer authorized is
 * evicted from its private room and the client is notified.
 *
 * Because `canJoinRoom` reads current state, a single revalidation pass covers
 * every revocation source:
 *   - membership ACTIVE -> INACTIVE
 *   - branch assignment ACTIVE -> INACTIVE
 *   - assignment validUntil passed (expiry)
 *   - organization SUSPENDED / ARCHIVED (org rooms, branch/counter scopes)
 *
 * The caller decides WHEN to revalidate:
 *   - assignment mutations call `revokeForMembership` directly (service hook);
 *   - org lifecycle transitions should call `revokeForOrganization`;
 *   - a low-cost sweep (`startSocketAccessSweep`) covers time-based expiry and
 *     any transition a caller forgot, as a defense-in-depth fallback.
 *
 * Distributed note: `io.sockets.sockets` is the local adapter's socket set.
 * On a multi-instance cluster you must route revocation to every instance
 * (e.g. publish the affected userId/orgId on a shared bus so each instance runs
 * the same local eviction). The eviction logic here is instance-local by
 * design; the cross-instance fan-out is an infrastructure concern.
 */

const { getIO } = require('../config/socket');
const { canJoinRoom } = require('./socketScope.service');

const PRIVATE_ROOM_PREFIXES = ['counter:', 'branch:', 'org:', 'ticket:'];

/** Private rooms carry protected data. `user:` rooms are the user's own
 *  identity channel (notifications) and are intentionally NOT revoked. */
function isPrivateRoom(room) {
  return PRIVATE_ROOM_PREFIXES.some((prefix) => room.startsWith(prefix));
}

/**
 * Revalidate one socket's private subscriptions against the live DB and evict
 * any that are no longer authorized. Fail-closed: a DB/authorization error
 * denies (evicts) rather than granting.
 */
async function evictIfDenied(socket) {
  if (!socket || !socket.userId) return;
  for (const room of socket.rooms) {
    if (!isPrivateRoom(room)) continue;
    let allowed = false;
    try {
      allowed = await canJoinRoom(socket, room);
    } catch (err) {
      allowed = false;
    }
    if (!allowed) {
      try {
        socket.leave(room);
        socket.emit('room_access_revoked', {
          room,
          reason: 'Your access to this room has been revoked',
          timestamp: new Date().toISOString(),
        });
        console.log(`[Socket.Access] Revoked ${socket.id} from private room ${room}`);
      } catch (e) {
        /* best-effort */
      }
    }
  }
}

function localSockets() {
  let io;
  try {
    io = getIO();
  } catch (e) {
    return [];
  }
  return [...(io.sockets?.sockets?.values() || [])];
}

/** Revoke (revalidate) all private subscriptions of one user. */
async function revokeForUser(userId) {
  if (!userId) return;
  for (const socket of localSockets()) {
    if (socket.userId && String(socket.userId) === String(userId)) {
      await evictIfDenied(socket);
    }
  }
}

/**
 * Disconnect every local socket of a user that authenticated with a stale
 * session version (e.g. after a password change or logout bumped
 * `User.sessionVersion`). Sockets remember the `sv` claim from their
 * handshake token (`socket.sessionVersion`, set in config/socket.js); any
 * mismatch means the credential is revoked and the live connection must not
 * keep receiving authenticated events. Best-effort and instance-local, like
 * the revocation sweep above. Returns the number of sockets disconnected.
 */
function disconnectStaleUserSockets(userId, currentSessionVersion) {
  if (!userId) return 0;
  const expected = Number(currentSessionVersion || 0);
  let disconnected = 0;
  for (const socket of localSockets()) {
    if (!socket.userId || String(socket.userId) !== String(userId)) continue;
    if (Number(socket.sessionVersion || 0) === expected) continue;
    try {
      socket.emit('session_revoked', {
        reason: 'Your session has been revoked. Please sign in again.',
        timestamp: new Date().toISOString(),
      });
      socket.disconnect(true);
      disconnected += 1;
    } catch (e) {
      /* best-effort: the HTTP token is already revoked regardless */
    }
  }
  return disconnected;
}

/** Revoke all private subscriptions of the user who owns a membership. */
async function revokeForMembership(membershipId) {
  if (!membershipId) return;
  const OrganizationMembership = require('../models/OrganizationMembership');
  let membership = null;
  try {
    membership = await OrganizationMembership.findById(membershipId).select('userId').lean();
  } catch (e) {
    return;
  }
  if (membership && membership.userId) {
    await revokeForUser(membership.userId);
  }
}

/** Revoke private subscriptions for everyone in an organization (lifecycle).

 *  Cheap pre-filter: only touch sockets that currently hold a private room. */
async function revokeForOrganization(organizationId) {
  if (!organizationId) return;
  for (const socket of localSockets()) {
    const holdsPrivate = [...socket.rooms].some((r) => isPrivateRoom(r));
    if (!holdsPrivate) continue;
    await evictIfDenied(socket);
  }
}

/** Revalidate every connected socket's private subscriptions. */
async function revalidateAll() {
  for (const socket of localSockets()) {
    await evictIfDenied(socket);
  }
}

// ── Defense-in-depth sweep (time-based expiry & missed transitions) ───────
let sweepIntervalId = null;

function startSocketAccessSweep(intervalMs = 30000) {
  if (!sweepIntervalId) {
    sweepIntervalId = setInterval(() => {
      try {
        void revalidateAll();
      } catch (err) {
        console.warn('[Socket.Access] sweep error:', err.message);
      }
    }, intervalMs);
  }
  return sweepIntervalId;
}

function stopSocketAccessSweep() {
  if (sweepIntervalId) {
    clearInterval(sweepIntervalId);
    sweepIntervalId = null;
  }
}

module.exports = {
  evictIfDenied,
  revokeForUser,
  revokeForMembership,
  revokeForOrganization,
  revalidateAll,
  disconnectStaleUserSockets,
  startSocketAccessSweep,
  stopSocketAccessSweep,
};
