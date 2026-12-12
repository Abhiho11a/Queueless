import api from './client';

/**
 * Platform / Super Admin API (Phase 2.4).
 * All calls hit the explicit platform endpoints under /api/super-admin.
 * These are guarded server-side by requirePlatformAdmin.
 */
export const superAdminApi = {
  overview: () => api.get('/super-admin/overview'),

  // Organizations
  listOrganizations: (params) => api.get('/super-admin/organizations', { params }),
  getOrganization: (id) => api.get(`/super-admin/organizations/${id}`),
  createOrganizationWithOwner: (data) => api.post('/super-admin/organizations', data),
  provisionOrganizationWithAdmin: (data) =>
    api.post('/super-admin/organizations/provision', data),
  /** Delete an organization (hard delete) */
  deleteOrganization: (id) => api.delete(`/super-admin/organizations/${id}`),

  // Invitations
  listInvitations: (params) => api.get('/super-admin/invitations', { params }),
  resendInvitation: (id) => api.post(`/super-admin/invitations/${id}/resend`),
  revokeInvitation: (id) => api.post(`/super-admin/invitations/${id}/revoke`),

  // Platform users
  listUsers: (params) => api.get('/super-admin/users', { params }),
  getUser: (id) => api.get(`/super-admin/users/${id}`),
  deleteUser: (id) => api.delete(`/super-admin/users/${id}`),

  // Audit logs
  listAudits: (params) => api.get('/super-admin/audits', { params }),
};
