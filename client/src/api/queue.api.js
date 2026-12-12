import api from './client';

export const queueApi = {
  // Public Customer Operations
  joinQueue: (data) => api.post('/queues/join', data),
  // trackEntry supports an optional capability token for guest (unauthenticated)
  // tracking. The token is the one returned at join time and is passed as a
  // query param; authenticated customers are authorized by their own JWT.
  trackEntry: (entryId, trackToken) =>
    api.get(`/queues/entries/${entryId}/track`, {
      params: trackToken ? { token: trackToken } : undefined,
    }),

  // Staff / Admin Operational Console
  getWaitingEntries: (serviceIds) =>
    api.get('/queues/waiting', {
      params: { serviceIds: serviceIds ? serviceIds.join(',') : undefined },
    }),

  callNext: (counterId) => api.post('/queues/call-next', { counterId }),
  recallEntry: (entryId) => api.post(`/queues/entries/${entryId}/recall`),
  updateStatus: (entryId, status) => api.patch(`/queues/entries/${entryId}/status`, { status }),
  cancelTicket: (entryId, trackToken) =>
    api.post(`/queues/entries/${entryId}/cancel`, trackToken ? { trackToken } : {}),
  completeTicket: (entryId, trackToken) =>
    api.post(`/queues/entries/${entryId}/complete`, trackToken ? { trackToken } : {}),

  // Staff's own processing history (Phase 2.6).
  getMyHistory: () => api.get('/queues/my-history'),
};
