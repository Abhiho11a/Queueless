import api from './client';

export const organizationApi = {
  // Public Organization Discovery
  list: (params) => api.get('/organizations', { params }),
  getBySlug: (slug) => api.get(`/organizations/slug/${slug}`),
  listBranches: (orgId) => api.get(`/organizations/${orgId}/branches`),

  // Tenant Admin Portal Operations
  create: (data) => api.post('/organizations', data),
  getMyOrg: () => api.get('/organizations/my'),
  update: (orgId, data) => api.put(`/organizations/${orgId}`, data),
  createBranch: (orgId, data) => api.post(`/organizations/${orgId}/branches`, data),
  updateBranch: (orgId, branchId, data) => api.put(`/organizations/${orgId}/branches/${branchId}`, data),
};
