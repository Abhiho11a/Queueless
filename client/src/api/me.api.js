import api from './client';

/**
 * Workspace / self-service API (mirrors `server/src/routes/me.routes.js`).
 * All endpoints are scoped to the authenticated user's own memberships.
 */
export const meApi = {
  listMemberships: () => api.get('/me/memberships'),
  selectWorkspace: (membershipId) => api.post('/me/workspace', { membershipId }),
  // Staff self-service: the authenticated user's ACTIVE assigned branches.
  getStaffBranches: () => api.get('/me/staff-branches'),
};
