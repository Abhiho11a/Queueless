import api from './client';

/**
 * BranchAssignment management API (Phase 2.6).
 * Membership-scoped: the backend enforces branch scope and the inviter's
 * authority on every call.
 */
export const assignmentApi = {
  list: (params) => api.get('/assignments', { params }),
  create: (data) => api.post('/assignments', data),
  update: (id, data) => api.patch(`/assignments/${id}`, data),
  deactivate: (id) => api.post(`/assignments/${id}/deactivate`),
  reactivate: (id) => api.post(`/assignments/${id}/reactivate`),
};
