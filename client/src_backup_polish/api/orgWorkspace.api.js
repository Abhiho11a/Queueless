import api from './client';

/**
 * Organization Owner / Manager workspace API (Phase 2.5).
 *
 * All calls carry the active workspace context: the request interceptor
 * attaches `x-workspace` (the signed membership/workspace JWT) from
 * localStorage, and the backend membership middleware rechecks the membership
 * and scope on every request. A stale/revoked workspace fails closed.
 */
export const orgWorkspaceApi = {
  // ── Membership / workspace context ─────────────────────────────────────
  getMemberships: () => api.get('/me/memberships'),
  selectWorkspace: (membershipId) =>
    api.post('/me/workspace', { membershipId }),
  clearWorkspace: () => {
    localStorage.removeItem('queueless_workspace');
    localStorage.removeItem('queueless_workspace_membership_id');
  },

  // ── Organization profile & branches ────────────────────────────────────
  // Membership-scoped reads. /my resolves via the legacy tenant when present;
  // the workspace falls back to the membership-tenant organization + branches.
  getMyOrganization: () => api.get('/organizations/my'),
  getOrganization: (orgId) => api.get(`/super-admin/organizations/${orgId}`),
  listBranches: (orgId) => api.get(`/organizations/${orgId}/branches`),
  updateOrganization: (orgId, data) => api.put(`/organizations/${orgId}`, data),
  createBranch: (orgId, data) => api.post(`/organizations/${orgId}/branches`, data),
  updateBranch: (orgId, branchId, data) =>
    api.put(`/organizations/${orgId}/branches/${branchId}`, data),

  // ── Hierarchy management ───────────────────────────────────────────────
  getDepartmentBranches: () => api.get('/hierarchy/branches'),
  createDepartment: (data) => api.post('/hierarchy/departments', data),
  getDepartments: () => api.get('/hierarchy/departments'),
  createService: (data) => api.post('/hierarchy/services', data),
  updateServiceAppointmentSettings: (serviceId, data) =>
    api.patch(`/hierarchy/services/${serviceId}/appointment-settings`, data),
  getServices: (params) => api.get('/hierarchy/services', { params }),
  createCounter: (data) => api.post('/hierarchy/counters', data),
  getCounters: () => api.get('/hierarchy/counters'),
  updateCounterStatus: (counterId, data) =>
    api.patch(`/hierarchy/counters/${counterId}/status`, data),

  // ── Team / invitations ────────────────────────────────────────────────
  listMembers: () => api.get('/staff'),
  createInvitation: (data) => api.post('/invitations', data),
  listInvitations: () => api.get('/invitations'),
  resendInvitation: (id) => api.post(`/invitations/${id}/resend`),
  revokeInvitation: (id) => api.post(`/invitations/${id}/revoke`),

  // ── Analytics & audit ─────────────────────────────────────────────────
  getOverview: (params) => api.get('/analytics/overview', { params }),
};
