/**
 * Application-wide constants and enumerations
 */

const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  ORGANIZATION_ADMIN: 'ORGANIZATION_ADMIN',
  STAFF: 'STAFF',
  CUSTOMER: 'CUSTOMER',
});

const USER_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED',
  PENDING_SETUP: 'PENDING_SETUP',
});

const QUEUE_ENTRY_STATUS = Object.freeze({
  WAITING: 'WAITING',
  CALLED: 'CALLED',
  IN_SERVICE: 'IN_SERVICE',
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
  NO_SHOW: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
});

const QUEUE_STATUS = Object.freeze({
  OPEN: 'OPEN',
  PAUSED: 'PAUSED',
  CLOSED: 'CLOSED',
});

const COUNTER_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  OFFLINE: 'OFFLINE',
});

const APPOINTMENT_STATUS = Object.freeze({
  BOOKED: 'BOOKED',
  CONFIRMED: 'CONFIRMED',
  CHECKED_IN: 'CHECKED_IN',
  IN_QUEUE: 'IN_QUEUE',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
});

const INDUSTRY_TYPES = Object.freeze([
  'HEALTHCARE',
  'EDUCATION',
  'BANKING',
  'GOVERNMENT',
  'RETAIL',
  'SERVICE_CENTER',
  'OTHER',
]);

const QUEUE_EVENT_TYPES = Object.freeze({
  QUEUE_JOINED: 'QUEUE_JOINED',
  TOKEN_CALLED: 'TOKEN_CALLED',
  TOKEN_RECALLED: 'TOKEN_RECALLED',
  SERVICE_STARTED: 'SERVICE_STARTED',
  SERVICE_COMPLETED: 'SERVICE_COMPLETED',
  TOKEN_SKIPPED: 'TOKEN_SKIPPED',
  MARKED_NO_SHOW: 'MARKED_NO_SHOW',
  QUEUE_CANCELLED: 'QUEUE_CANCELLED',
});

// NOTE: queue-entry state transitions are owned by VALID_TRANSITIONS in
// services/queue.service.js. A divergent copy previously lived here and was
// removed in Phase 4.4 (BUG-11/L-15).

// --- Phase 2.1: Organization membership / invitation (canonical, additive) ---
// Canonical organizational roles (Phase 2.0 D3). These are the ONLY role
// strings used on memberships. The legacy ROLES.ORGANIZATION_ADMIN /
// ROLES.CUSTOMER values remain for backward compatibility and are NOT reused
// here (aliases like OWNER / ORG_MANAGER / QUEUE_STAFF are banned).
const MEMBERSHIP_ROLES = Object.freeze({
  ORGANIZATION_OWNER: 'ORGANIZATION_OWNER',
  ORGANIZATION_MANAGER: 'ORGANIZATION_MANAGER',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  STAFF: 'STAFF',
});

// Membership lifecycle. Only ACTIVE grants access.
const MEMBERSHIP_STATUS = Object.freeze({
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
});

// Organization-manager scope (Phase 2.0 D4).
const MANAGER_SCOPE = Object.freeze({
  ORG_WIDE: 'ORG_WIDE',
  SELECTED_BRANCHES: 'SELECTED_BRANCHES',
});

// Invitation lifecycle: PENDING -> ACCEPTED | EXPIRED | REVOKED.
const INVITATION_STATUS = Object.freeze({
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  EXPIRED: 'EXPIRED',
  REVOKED: 'REVOKED',
});

// Branch assignment lifecycle (per-assignment toggle).
const BRANCH_ASSIGNMENT_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
});

// ── Phase 2.3: Organization lifecycle (Phase 2.0 D2.5 / D8) ──────────────
// Additive to the legacy ACTIVE / INACTIVE values, which remain valid for
// backward compatibility with existing records. No bulk migration runs.
const ORGANIZATION_LIFECYCLE = Object.freeze({
  PENDING_OWNER_ACTIVATION: 'PENDING_OWNER_ACTIVATION',
  ONBOARDING: 'ONBOARDING',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED',
  ARCHIVED: 'ARCHIVED',
});

// ── Phase 2.3: Audit actions (append-only audit log) ──────────────────────
const AUDIT_ACTIONS = Object.freeze({
  ORGANIZATION_CREATED: 'ORGANIZATION_CREATED',
  INVITATION_CREATED: 'INVITATION_CREATED',
  INVITATION_RESENT: 'INVITATION_RESENT',
  INVITATION_REVOKED: 'INVITATION_REVOKED',
  INVITATION_ACCEPTED: 'INVITATION_ACCEPTED',
  MEMBERSHIP_CREATED: 'MEMBERSHIP_CREATED',
  ORGANIZATION_STATE_CHANGED: 'ORGANIZATION_STATE_CHANGED',
  BRANCH_ASSIGNMENT_CREATED: 'BRANCH_ASSIGNMENT_CREATED',
  BRANCH_ASSIGNMENT_UPDATED: 'BRANCH_ASSIGNMENT_UPDATED',
  BRANCH_ASSIGNMENT_DEACTIVATED: 'BRANCH_ASSIGNMENT_DEACTIVATED',
  ORGANIZATION_DELETED: 'ORGANIZATION_DELETED',
  USER_DELETED: 'USER_DELETED',
});

const SOCKET_EVENTS = Object.freeze({
  // Server -> Client
  QUEUE_STATE_CHANGED: 'queue:state_changed',
  QUEUE_TOKEN_CALLED: 'queue:token_called',
  QUEUE_APPROACHING: 'queue:approaching',
  COUNTER_STATUS_UPDATED: 'counter:status_updated',
  NOTIFICATION_RECEIVED: 'notification:received',

  // Client -> Server
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
  STAFF_JOIN_COUNTER: 'staff_join_counter',
});

module.exports = {
  ROLES,
  USER_STATUS,
  QUEUE_ENTRY_STATUS,
  QUEUE_STATUS,
  COUNTER_STATUS,
  APPOINTMENT_STATUS,
  INDUSTRY_TYPES,
  QUEUE_EVENT_TYPES,
  SOCKET_EVENTS,
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  MANAGER_SCOPE,
  INVITATION_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  ORGANIZATION_LIFECYCLE,
  AUDIT_ACTIONS,
};
