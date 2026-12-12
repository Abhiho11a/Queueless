/**
 * Centralized permission policy (Phase 2.2).
 *
 * This is the single source of truth for WHAT each canonical role may do. Scope
 * (WHICH organization / branch / service / counter) is enforced separately by
 * the membership authorization middleware using the active membership and its
 * BranchAssignments — see middleware/membership.middleware.js.
 *
 * Frozen naming (Phase 2.0 D3): platform roles SUPER_ADMIN / USER live on User;
 * organizational roles live on OrganizationMembership.
 */

const { MEMBERSHIP_ROLES } = require('../constants');

// ── Permission identifiers (grouped by functional area) ────────────────────
const PERMISSIONS = Object.freeze({
  // Platform (SUPER_ADMIN only)
  PLATFORM_MANAGE_ORGANIZATIONS: 'platform:manage_organizations',
  PLATFORM_VIEW_ANALYTICS: 'platform:view_analytics',
  PLATFORM_MANAGE_USERS: 'platform:manage_users',

  // Organization administration
  ORG_VIEW: 'org:view',
  ORG_UPDATE_SETTINGS: 'org:update_settings',
  ORG_MANAGE_BRANCHES: 'org:manage_branches',
  ORG_MANAGE_DEPARTMENTS: 'org:manage_departments',
  ORG_MANAGE_SERVICES: 'org:manage_services',
  ORG_MANAGE_COUNTERS: 'org:manage_counters',
  ORG_MANAGE_OPERATIONAL_CONFIG: 'org:manage_operational_config',

  // Team administration
  TEAM_VIEW_MEMBERS: 'team:view_members',
  TEAM_INVITE: 'team:invite',
  TEAM_MANAGE_MEMBERSHIP_STATUS: 'team:manage_membership_status',
  TEAM_CREATE_REVOKE_BRANCH_ASSIGNMENTS: 'team:manage_branch_assignments',
  TEAM_CHANGE_ASSIGNMENT_SCOPE: 'team:change_assignment_scope',

  // Queue operations
  QUEUE_VIEW_WAITING: 'queue:view_waiting',
  QUEUE_CALL_NEXT: 'queue:call_next',
  QUEUE_RECALL: 'queue:recall',
  QUEUE_START_SERVICE: 'queue:start_service',
  QUEUE_COMPLETE: 'queue:complete',
  QUEUE_SKIP_NO_SHOW: 'queue:skip_no_show',
  QUEUE_CHANGE_COUNTER_STATUS: 'queue:change_counter_status',

  // Appointments
  APPOINTMENT_VIEW: 'appointment:view',
  APPOINTMENT_OPERATIONAL_ACTION: 'appointment:operational_action',
  APPOINTMENT_MANAGE_CONFIG: 'appointment:manage_config',

  // QR generation (physical stands/kiosks are tenant-scoped printable assets)
  QR_GENERATE: 'qr:generate',

  // Analytics
  ANALYTICS_PLATFORM: 'analytics:platform',
  ANALYTICS_ORG: 'analytics:org',
  ANALYTICS_BRANCH: 'analytics:branch',
});

const P = PERMISSIONS;

// ── Role → permission sets ─────────────────────────────────────────────────
// SUPER_ADMIN is evaluated on the platform path (User). The four membership
// roles below are evaluated against an active OrganizationMembership.
const PLATFORM_PERMISSIONS = Object.freeze([
  P.PLATFORM_MANAGE_ORGANIZATIONS,
  P.PLATFORM_VIEW_ANALYTICS,
  P.PLATFORM_MANAGE_USERS,
  P.ORG_VIEW,
  P.ANALYTICS_PLATFORM,
  P.ANALYTICS_ORG,
  P.ANALYTICS_BRANCH,
  P.QR_GENERATE,
  // Platform support may operate desks across tenants (BUG-18): the queue
  // and appointment operational routes advertise SUPER_ADMIN, so the
  // platform permission set must actually include those operations. Tenant
  // scoping for platform callers is resolved from the target resource in
  // the service layer (see queue.service isPlatformAdmin handling).
  P.QUEUE_VIEW_WAITING,
  P.QUEUE_CALL_NEXT,
  P.QUEUE_RECALL,
  P.QUEUE_START_SERVICE,
  P.QUEUE_COMPLETE,
  P.QUEUE_SKIP_NO_SHOW,
  P.QUEUE_CHANGE_COUNTER_STATUS,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_OPERATIONAL_ACTION,
]);

const ORGANIZATION_OWNER_PERMISSIONS = Object.freeze([
  P.ORG_VIEW,
  P.ORG_UPDATE_SETTINGS,
  P.ORG_MANAGE_BRANCHES,
  P.ORG_MANAGE_DEPARTMENTS,
  P.ORG_MANAGE_SERVICES,
  P.ORG_MANAGE_COUNTERS,
  P.ORG_MANAGE_OPERATIONAL_CONFIG,
  P.TEAM_VIEW_MEMBERS,
  P.TEAM_INVITE,
  P.TEAM_MANAGE_MEMBERSHIP_STATUS,
  P.TEAM_CREATE_REVOKE_BRANCH_ASSIGNMENTS,
  P.TEAM_CHANGE_ASSIGNMENT_SCOPE,
  P.QUEUE_VIEW_WAITING,
  P.QUEUE_CALL_NEXT,
  P.QUEUE_RECALL,
  P.QUEUE_START_SERVICE,
  P.QUEUE_COMPLETE,
  P.QUEUE_SKIP_NO_SHOW,
  P.QUEUE_CHANGE_COUNTER_STATUS,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_OPERATIONAL_ACTION,
  P.APPOINTMENT_MANAGE_CONFIG,
  P.QR_GENERATE,
  P.ANALYTICS_ORG,
  P.ANALYTICS_BRANCH,
]);

const ORGANIZATION_MANAGER_PERMISSIONS = Object.freeze([
  P.ORG_VIEW,
  P.ORG_MANAGE_BRANCHES,
  P.ORG_MANAGE_DEPARTMENTS,
  P.ORG_MANAGE_SERVICES,
  P.ORG_MANAGE_COUNTERS,
  P.ORG_MANAGE_OPERATIONAL_CONFIG,
  P.TEAM_VIEW_MEMBERS,
  P.TEAM_INVITE,
  P.TEAM_MANAGE_MEMBERSHIP_STATUS,
  P.TEAM_CREATE_REVOKE_BRANCH_ASSIGNMENTS,
  P.TEAM_CHANGE_ASSIGNMENT_SCOPE,
  P.QUEUE_VIEW_WAITING,
  P.QUEUE_CALL_NEXT,
  P.QUEUE_RECALL,
  P.QUEUE_START_SERVICE,
  P.QUEUE_COMPLETE,
  P.QUEUE_SKIP_NO_SHOW,
  P.QUEUE_CHANGE_COUNTER_STATUS,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_OPERATIONAL_ACTION,
  P.QR_GENERATE,
  P.ANALYTICS_ORG,
  P.ANALYTICS_BRANCH,
]);

const BRANCH_MANAGER_PERMISSIONS = Object.freeze([
  P.ORG_VIEW,
  P.TEAM_VIEW_MEMBERS,
  P.TEAM_INVITE,
  P.TEAM_CREATE_REVOKE_BRANCH_ASSIGNMENTS,
  P.TEAM_CHANGE_ASSIGNMENT_SCOPE,
  P.QUEUE_VIEW_WAITING,
  P.QUEUE_CALL_NEXT,
  P.QUEUE_RECALL,
  P.QUEUE_START_SERVICE,
  P.QUEUE_COMPLETE,
  P.QUEUE_SKIP_NO_SHOW,
  P.QUEUE_CHANGE_COUNTER_STATUS,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_OPERATIONAL_ACTION,
  P.QR_GENERATE,
  P.ANALYTICS_BRANCH,
]);

const STAFF_PERMISSIONS = Object.freeze([
  P.QUEUE_VIEW_WAITING,
  P.QUEUE_CALL_NEXT,
  P.QUEUE_RECALL,
  P.QUEUE_START_SERVICE,
  P.QUEUE_COMPLETE,
  P.QUEUE_SKIP_NO_SHOW,
  P.QUEUE_CHANGE_COUNTER_STATUS,
  P.APPOINTMENT_VIEW,
  P.APPOINTMENT_OPERATIONAL_ACTION,
  P.QR_GENERATE,
]);

const MEMBERSHIP_PERMISSIONS = Object.freeze({
  [MEMBERSHIP_ROLES.ORGANIZATION_OWNER]: ORGANIZATION_OWNER_PERMISSIONS,
  [MEMBERSHIP_ROLES.ORGANIZATION_MANAGER]: ORGANIZATION_MANAGER_PERMISSIONS,
  [MEMBERSHIP_ROLES.BRANCH_MANAGER]: BRANCH_MANAGER_PERMISSIONS,
  [MEMBERSHIP_ROLES.STAFF]: STAFF_PERMISSIONS,
});

const PLATFORM_ROLE_PERMISSIONS = Object.freeze({
  SUPER_ADMIN: PLATFORM_PERMISSIONS,
  USER: [],
});

/**
 * Does the given set of permissions include `permission`?
 */
function hasPermission(permissionSet, permission) {
  return Array.isArray(permissionSet) && permissionSet.includes(permission);
}

/**
 * Permission set for a platform role (SUPER_ADMIN / USER).
 */
function permissionsForPlatformRole(role) {
  return PLATFORM_ROLE_PERMISSIONS[role] || [];
}

/**
 * Permission set for an organizational membership role. Returns [] for unknown
 * roles (fail closed).
 */
function permissionsForMembershipRole(role) {
  return MEMBERSHIP_PERMISSIONS[role] || [];
}

module.exports = {
  PERMISSIONS,
  hasPermission,
  permissionsForPlatformRole,
  permissionsForMembershipRole,
};
