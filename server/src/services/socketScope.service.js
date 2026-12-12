/**
 * Socket.IO room authorization (Phase 2.2, §7).
 *
 * Reuses the membership authorization layer (membership.service resolvers and
 * the permission policy) — NOT a separate/weaker RBAC. Each private-room join
 * is revalidated against the database, so a socket whose membership or
 * assignment has since become inactive is denied immediately.
 *
 * Public service-viewer rooms stay anonymous and aggregate-only.
 */

const mongoose = require('mongoose');
const { QueueEntry } = require('../models/QueueEntry');
const { Organization } = require('../models/Organization');
const Branch = require('../models/Branch');
const Counter = require('../models/Counter');
const membershipService = require('./membership.service');
const { AppError } = require('../utils/apiResponse');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ROLES,
} = require('../constants');

const isPlatformAdmin = (socket) => Boolean(
  socket.userId && socket.isPlatformAdmin
);

/**
 * The exact room prefix -> kind map. Unknown prefixes are rejected (allowlist).
 */
const ROOM_KIND = {
  'service:': 'service',
  'user:': 'user',
  'ticket:': 'ticket',
  'org:': 'org',
  'branch:': 'branch',
  'counter:': 'counter',
};

function parseRoom(room) {
  for (const [prefix, kind] of Object.entries(ROOM_KIND)) {
    if (room.startsWith(prefix)) {
      const id = room.slice(prefix.length);
      if (!id) return null;
      return { kind, id };
    }
  }
  return null;
}

/**
 * Resolve the user's active membership in the context of a socket join.
 * Returns null when none (single active) or when selection is ambiguous —
 * callers decide what null means per room kind.
 *
 * Malformed / non-ObjectId client-supplied identities fail closed (return
 * null) rather than throwing a CastError — an unparseable identity must never
 * grant or crash a socket join.
 */
async function resolveSocketMembership(userId) {
  if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) return null;
  try {
    return await membershipService.resolveActiveMembership(userId);
  } catch (err) {
    if (err instanceof AppError) return null;
    throw err;
  }
}

const isValidObjectId = (id) => Boolean(id) && mongoose.Types.ObjectId.isValid(String(id));

async function publicServiceRoom(room, socket) {
  // Public service-viewer rooms accept authenticated AND anonymous sockets.
  // Only the service resource must be valid.
  const serviceId = room.slice('service:'.length);
  if (!isValidObjectId(serviceId)) return false;
  const Service = require('../models/Service');
  const service = await Service.findById(serviceId).select('_id').lean();
  return Boolean(service);
}

async function userRoom(room, socket) {
  const id = room.slice('user:'.length);
  return Boolean(socket.userId) && String(socket.userId) === String(id);
}

async function ticketRoom(room, socket) {
  if (!socket.userId) return false;
  if (isPlatformAdmin(socket)) return true; // platform support oversight
  const entryId = room.slice('ticket:'.length);
  if (!isValidObjectId(entryId)) return false;
  const entry = await QueueEntry.findById(entryId).select('customerId organizationId').lean();
  if (!entry) return false;

  const isOwner = entry.customerId && String(entry.customerId) === String(socket.userId);
  if (isOwner) return true;

  // Staff/admin of the same organization — access is scoped to the ticket's
  // branch (BUG-04 / L-04): a membership may not subscribe to tickets outside
  // its branch scope. Org-wide owners/managers keep whole-org access.
  const membership = await resolveSocketMembership(socket.userId);
  if (membership && String(membership.organizationId) === String(entry.organizationId)) {
    const scope = await membershipService.buildMembershipScope(membership);
    if (scope.orgWide) return true;
    const entryBranchId = entry.branchId ? String(entry.branchId) : null;
    if (entryBranchId && (scope.branches || []).includes(entryBranchId)) return true;
    return false; // scopeless or wrong-branch membership: fail closed
  }
  if (socket.organizationId && String(socket.organizationId) === String(entry.organizationId)) {
    const legacyStaff = ['STAFF', 'ORGANIZATION_ADMIN'].includes(socket.userRole);
    return legacyStaff;
  }
  return false;
}

async function orgRoom(room, socket) {
  if (!socket.userId) return false;
  if (isPlatformAdmin(socket)) return true;
  const orgId = room.slice('org:'.length);
  if (!isValidObjectId(orgId)) return false;
  const membership = await resolveSocketMembership(socket.userId);
  if (!membership) return false;
  if (String(membership.organizationId) !== String(orgId)) return false;
  // Organization must be active.
  const org = await Organization.findById(orgId).select('status').lean();
  return Boolean(org && org.status === 'ACTIVE');
}

async function branchRoom(room, socket) {
  if (!socket.userId) return false;
  if (isPlatformAdmin(socket)) return true;
  const branchId = room.slice('branch:'.length);
  if (!isValidObjectId(branchId)) return false;
  const membership = await resolveSocketMembership(socket.userId);
  if (!membership) return false;

  const scope = await membershipService.buildMembershipScope(membership);
  if (scope.orgWide) {
    // Owner / ORG_WIDE manager: any branch within their own organization.
    const branch = await Branch.findById(branchId).select('organizationId').lean();
    return Boolean(
      branch && String(branch.organizationId) === String(membership.organizationId)
    );
  }
  return (scope.branches || []).some((b) => String(b) === String(branchId));
}

async function counterRoom(room, socket) {
  if (!socket.userId) return false;
  if (isPlatformAdmin(socket)) return true;
  const counterId = room.slice('counter:'.length);
  if (!isValidObjectId(counterId)) return false;
  const membership = await resolveSocketMembership(socket.userId);
  if (!membership) return false;

  const counter = await Counter.findById(counterId).select('organizationId branchId').lean();
  if (!counter) return false;
  if (String(counter.organizationId) !== String(membership.organizationId)) return false;

  const scope = await membershipService.buildMembershipScope(membership);
  if (scope.orgWide) return true;

  const inCounters = (scope.counters || []).some((c) => String(c) === String(counterId));
  if (inCounters) return true;

  // Otherwise the counter's branch must be within the staff's branch scope.
  const branchInScope = (scope.branches || []).some((b) => String(b) === String(counter.branchId));
  return branchInScope;
}

/**
 * Decide whether a socket may join a room.
 * @param {object} socket - Socket.IO socket (has userId, userRole, organizationId,
 *                          isPlatformAdmin once populated).
 * @param {string} room - trimmed room name.
 * @returns {Promise<boolean>}
 */
async function canJoinRoom(socket, room) {
  const parsed = parseRoom(room);
  if (!parsed) return false;
  const { kind, id } = parsed;
  switch (kind) {
    case 'service': return publicServiceRoom('service:' + id, socket);
    case 'user': return userRoom('user:' + id, socket);
    case 'ticket': return ticketRoom('ticket:' + id, socket);
    case 'org': return orgRoom('org:' + id, socket);
    case 'branch': return branchRoom('branch:' + id, socket);
    case 'counter': return counterRoom('counter:' + id, socket);
    default: return false;
  }
}

module.exports = { canJoinRoom };
