import api from './client';

export const hierarchyApi = {
  // Public Discovery (Simplified Architecture: Organization → Counters)
  getPublicCounters: (orgId, params) => api.get(`/hierarchy/public/${orgId}/counters`, { params }),
  getCounterLiveStats: (counterId) => api.get(`/hierarchy/public/counters/${counterId}/live-stats`),

  // Legacy public service discovery (preserved for backward compatibility)
  getPublicServices: (orgId, params) => api.get(`/hierarchy/public/${orgId}/services`, { params }),
  getPublicDepartments: (orgId, params) => api.get(`/hierarchy/public/${orgId}/departments`, { params }),

  // Admin Management (Simplified Architecture)
  createCounter: (data) => api.post('/hierarchy/counters', data),
  getCounters: (params) => api.get('/hierarchy/counters', { params }),
  updateCounter: (counterId, data) => api.put(`/hierarchy/counters/${counterId}`, data),
  updateCounterStatus: (counterId, data) => api.patch(`/hierarchy/counters/${counterId}/status`, data),
  deleteCounter: (counterId) => api.delete(`/hierarchy/counters/${counterId}`),

  // Legacy Admin Management (preserved for backward compatibility)
  createDepartment: (data) => api.post('/hierarchy/departments', data),
  getDepartments: (params) => api.get('/hierarchy/departments', { params }),

  createService: (data) => api.post('/hierarchy/services', data),
  updateServiceAppointmentSettings: (serviceId, data) =>
    api.patch(`/hierarchy/services/${serviceId}/appointment-settings`, data),
  getServices: (params) => api.get('/hierarchy/services', { params }),
};
