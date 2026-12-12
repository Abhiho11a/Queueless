/**
 * Pure, dependency-free workspace resolution logic (Phase 2.9).
 *
 * Kept separate from `workspaceResolver.js` so it can be unit-tested with
 * `node:test` without pulling in the API/network module chain. All decision
 * functions here are pure: they neither fetch nor trust anything from the
 * frontend beyond the (backend-supplied) user payload and membership list.
 *
 * Workspace kinds:
 *   - SUPER_ADMIN               -> platform administration
 *   - ORGANIZATION              -> membership-protected org workspace (owner/manager)
 *   - LEGACY_ORG                -> legacy /admin/dashboard (not membership-gated)
 *   - BRANCH                    -> branch manager workspace (membership-gated)
 *   - STAFF                     -> staff workspace (membership-gated)
 *   - CUSTOMER                  -> no active membership / default
 */
export const WORKSPACE_KINDS = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ORGANIZATION: 'ORGANIZATION',
  LEGACY_ORG: 'LEGACY_ORG',
  BRANCH: 'BRANCH',
  STAFF: 'STAFF',
  CUSTOMER: 'CUSTOMER',
};

/** Map an active membership role -> the workspace kind it opens. */
export const MEMBERSHIP_ROLE_KIND = {
  ORGANIZATION_OWNER: WORKSPACE_KINDS.ORGANIZATION,
  ORGANIZATION_MANAGER: WORKSPACE_KINDS.ORGANIZATION,
  BRANCH_MANAGER: WORKSPACE_KINDS.BRANCH,
  STAFF: WORKSPACE_KINDS.STAFF,
};

/**
 * Legacy User.role fallback (migration window).
 * NOTE: legacy ORG/STAFF roles intentionally do NOT map to the membership-
 * protected /workspace or /staff/dashboard routes — those require an active
 * OrganizationMembership. Legacy org-admins route to /admin/dashboard, which
 * is NOT membership-gated.
 */
export const LEGACY_ROLE_KIND = {
  SUPER_ADMIN: WORKSPACE_KINDS.SUPER_ADMIN,
  ORGANIZATION_ADMIN: WORKSPACE_KINDS.LEGACY_ORG,
};

/**
 * Is the user a platform admin (trusted backend fields)?
 * Accepts the new `platformRole` (authoritative) and the legacy `role`
 * fallback for the migration window. Never trusts a client-supplied role.
 */
export function isPlatformAdmin(user) {
  return Boolean(
    user && (user.platformRole === 'SUPER_ADMIN' || user.role === 'SUPER_ADMIN')
  );
}

/**
 * Core gate for membership-protected workspaces.
 * True only when at least one membership whose status is 'ACTIVE' has a role
 * in `allowedMembershipRoles`. Inactive/pending/expired/revoked memberships
 * never pass, and legacy `user.role` values are NOT consulted here — a route
 * guarded by this helper cannot be opened by a legacy role alone.
 */
export function hasAllowedMembership(memberships, allowedMembershipRoles) {
  if (!allowedMembershipRoles || !allowedMembershipRoles.length) return false;
  return (memberships || []).some(
    (m) => m.status === 'ACTIVE' && allowedMembershipRoles.includes(m.role)
  );
}

/**
 * Pure workspace-kind resolution.
 *
 * `loadMemberships` is the injected data source (a promise resolving to a list
 * of ACTIVE memberships). It is injected so the core stays free of network
 * imports and is trivially testable.
 *
 * Fails CLOSED: if the loader throws, the user is treated as having no active
 * membership and resolves to Customer/legacy — never to a protected workspace.
 */
export async function resolveWorkspaceKindCore(user, { loadMemberships } = {}) {
  if (!user) return { kind: null, memberships: [], requiresSelection: false };

  // 1. Platform admin is always Super Admin — never subject to org membership.
  if (isPlatformAdmin(user)) {
    return { kind: WORKSPACE_KINDS.SUPER_ADMIN, memberships: [], requiresSelection: false };
  }

  // 2. Membership model is authoritative for organizational roles.
  let active = [];
  try {
    active = (await (loadMemberships ? loadMemberships() : Promise.resolve([]))) || [];
  } catch {
    active = []; // fail closed
  }
  active = active.filter((m) => m.status === 'ACTIVE');

  if (active.length > 1) {
    // Multiple active memberships: require explicit workspace selection.
    return { kind: null, memberships: active, requiresSelection: true };
  }

  const membership = active[0];
  if (membership) {
    const kind = MEMBERSHIP_ROLE_KIND[membership.role] || WORKSPACE_KINDS.ORGANIZATION;
    return { kind, memberships: active, requiresSelection: false };
  }

  // 3. No active membership: legacy role fallback (migration window).
  const legacyKind = LEGACY_ROLE_KIND[user.role];
  if (legacyKind) {
    return { kind: legacyKind, memberships: [], requiresSelection: false };
  }

  // 4. Default: Customer.
  return { kind: WORKSPACE_KINDS.CUSTOMER, memberships: [], requiresSelection: false };
}

/** Map a workspace kind to its default route. */
export function workspaceTargetPath(kind) {
  switch (kind) {
    case WORKSPACE_KINDS.SUPER_ADMIN:
      return '/super-admin/dashboard';
    case WORKSPACE_KINDS.ORGANIZATION:
      return '/workspace';
    case WORKSPACE_KINDS.LEGACY_ORG:
      return '/admin/dashboard';
    case WORKSPACE_KINDS.BRANCH:
      return '/branch-workspace';
    case WORKSPACE_KINDS.STAFF:
      return '/staff/dashboard';
    default:
      return '/directory';
  }
}
