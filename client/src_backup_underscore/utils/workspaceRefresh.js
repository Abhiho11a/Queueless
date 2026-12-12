/**
 * Workspace-context refresh detection (BUG-20).
 *
 * Workspace JWTs live 15 minutes (and are bound to the session version since
 * Phase 4.2). When one expires mid-session, multi-membership users get a 403
 * ("Multiple active memberships…" / "Selected workspace is no longer
 * active…"). The API client uses this predicate to transparently re-select
 * the workspace once and retry the original request.
 */
export const WORKSPACE_MEMBERSHIP_KEY = 'queueless_workspace_membership_id';

export function isWorkspaceRefreshError(status, message) {
  if (status !== 403) return false;
  return /multiple active memberships|workspace is no longer active|re-select/i.test(
    String(message || '')
  );
}
