/**
 * Workspace resolution — production wiring layer.
 *
 * Re-exports the pure decision logic from `workspaceResolver.core.js` and wires
 * the real API-backed membership loader into it. Keeps all network access out
 * of the core so the core is unit-testable with `node:test`.
 */
import { meApi } from '../api/me.api.js';

import {
  resolveWorkspaceKindCore,
} from './workspaceResolver.core.js';

export { WORKSPACE_KINDS } from './workspaceResolver.core.js';
export { isPlatformAdmin } from './workspaceResolver.core.js';
export { hasAllowedMembership } from './workspaceResolver.core.js';
export { workspaceTargetPath } from './workspaceResolver.core.js';

/**
 * Load the authenticated user's ACTIVE memberships from the backend.
 * @returns {Promise<Array>} active memberships (empty on error -> fail closed)
 */
export async function loadActiveMemberships() {
  try {
    const res = await meApi.listMemberships();
    const memberships = res?.data?.memberships || [];
    return memberships.filter((m) => m.status === 'ACTIVE');
  } catch {
    return [];
  }
}

/**
 * Resolve the effective workspace kind for a user using backend membership data.
 * @returns {Promise<{kind: string|null, memberships: Array, requiresSelection: boolean}>}
 */
export async function resolveWorkspaceKind(user, opts = {}) {
  return resolveWorkspaceKindCore(user, { loadMemberships: opts.loadMemberships || loadActiveMemberships });
}
