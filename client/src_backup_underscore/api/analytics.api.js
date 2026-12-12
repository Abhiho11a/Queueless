import api from './client';

export const analyticsApi = {
  getOverview: (params) => api.get('/analytics/overview', { params }),
  getBranchOverview: (branchId) => api.get(`/analytics/branch/${branchId}/overview`),
};

