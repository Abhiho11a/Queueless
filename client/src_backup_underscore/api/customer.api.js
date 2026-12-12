import api from './client';

export const customerApi = {
  // Fetch real aggregated metrics for the authenticated customer
  getDashboardStats: () => api.get('/customer/dashboard/stats'),

  // Fetch upcoming scheduled appointments with populated relations
  getUpcomingAppointments: () => api.get('/customer/dashboard/upcoming'),

  // Fetch the authenticated customer's active (unfinished) queue entry
  getActiveQueue: () => api.get('/customer/active-queue'),
};
