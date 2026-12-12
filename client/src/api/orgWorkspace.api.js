import api from './client';
import { hierarchyApi } from './hierarchy.api';
import { organizationApi } from './organization.api';

/**
 * QueueLess — Organization Admin API
 *
 * Centralized API layer for Organization Admin operations.
 *
 * Architecture:
 * Organization
 *    ├── Organization Profile
 *    ├── Counters
 *    │     ├── Counter Configuration
 *    │     ├── Staff Account
 *    │     ├── Queue Management
 *    │     └── Availability
 *    ├── Team Management
 *    ├── Invitations
 *    ├── Analytics
 *    └── Audit Logs
 *
 * All requests use the configured Axios client.
 * Authentication and workspace headers are attached by interceptors.
 */

export const orgWorkspaceApi = {

  // ============================================================
  // 1. WORKSPACE & MEMBERSHIP
  // ============================================================

  getMemberships: () =>
    api.get('/me/memberships'),

  selectWorkspace: (membershipId) =>
    api.post('/me/workspace', { membershipId }),

  clearWorkspace: () => {
    localStorage.removeItem('queueless_workspace');
    localStorage.removeItem('queueless_workspace_membership_id');
  },

  getCurrentWorkspace: () =>
    api.get('/me/workspace'),


  // ============================================================
  // 2. ORGANIZATION PROFILE
  // ============================================================

  getMyOrganization: () =>
    api.get('/organizations/my'),

  getOrganization: (orgId) =>
    api.get(`/super-admin/organizations/${orgId}`),

  updateOrganization: (orgId, data) =>
    api.put(`/organizations/${orgId}`, data),

  listBranches: (orgId) =>
    organizationApi.listBranches(orgId),

  getServices: (params = {}) =>
    hierarchyApi.getServices(params),


  // ============================================================
  // 3. COUNTER MANAGEMENT
  // ============================================================

  getCounters: (params = {}) =>
    api.get('/hierarchy/counters', { params }),

  getCounter: (counterId) =>
    api.get(`/hierarchy/counters/${counterId}`),

  createCounter: (data) =>
    api.post('/hierarchy/counters', data),

  updateCounter: (counterId, data) =>
    api.put(`/hierarchy/counters/${counterId}`, data),

  deleteCounter: (counterId) =>
    api.delete(`/hierarchy/counters/${counterId}`),

  updateCounterStatus: (counterId, data) =>
    api.patch(`/hierarchy/counters/${counterId}/status`, data),

  activateCounter: (counterId) =>
    api.patch(`/hierarchy/counters/${counterId}/status`, {
      status: 'ACTIVE',
    }),

  deactivateCounter: (counterId) =>
    api.patch(`/hierarchy/counters/${counterId}/status`, {
      status: 'INACTIVE',
    }),


  // ============================================================
  // 4. COUNTER STAFF ACCOUNT MANAGEMENT
  // ============================================================

  getCounterStaff: (counterId) =>
    api.get(`/hierarchy/counters/${counterId}/staff`),

  createCounterStaff: (counterId, data) =>
    api.post(`/hierarchy/counters/${counterId}/staff`, data),

  updateCounterStaff: (counterId, data) =>
    api.put(`/hierarchy/counters/${counterId}/staff`, data),

  updateCounterStaffEmail: (counterId, email) =>
    api.patch(`/hierarchy/counters/${counterId}/staff/email`, {
      email,
    }),

  resetCounterStaffPassword: (counterId, newPassword) =>
    api.patch(`/hierarchy/counters/${counterId}/staff/password`, {
      newPassword,
    }),

  removeCounterStaff: (counterId) =>
    api.delete(`/hierarchy/counters/${counterId}/staff`),


  // ============================================================
  // 5. COUNTER QUEUE CONFIGURATION
  // ============================================================

  getCounterConfiguration: (counterId) =>
    api.get(`/hierarchy/counters/${counterId}/configuration`),

  updateCounterConfiguration: (counterId, data) =>
    api.put(`/hierarchy/counters/${counterId}/configuration`, data),

  updateCounterCapacity: (counterId, maxCapacity) =>
    api.patch(`/hierarchy/counters/${counterId}/configuration`, {
      maxCapacity,
    }),

  updateAverageServiceDuration: (counterId, avgServiceDuration) =>
    api.patch(`/hierarchy/counters/${counterId}/configuration`, {
      avgServiceDuration,
    }),

  updateMinimumWaitingTime: (counterId, minWaitingTime) =>
    api.patch(`/hierarchy/counters/${counterId}/configuration`, {
      minWaitingTime,
    }),


  // ============================================================
  // 6. LIVE QUEUE MANAGEMENT
  // ============================================================

  getCounterQueue: (counterId, params = {}) =>
    api.get(`/queues/counter/${counterId}`, { params }),

  getCounterQueueStats: (counterId) =>
    api.get(`/queues/counter/${counterId}/stats`),

  callNextCustomer: (counterId) =>
    api.post(`/queues/counter/${counterId}/call-next`),

  startCustomerService: (entryId) =>
    api.post(`/queues/entries/${entryId}/start`),

  completeCustomerService: (entryId) =>
    api.post(`/queues/entries/${entryId}/complete`),

  skipCustomer: (entryId) =>
    api.post(`/queues/entries/${entryId}/skip`),

  markCustomerNoShow: (entryId) =>
    api.post(`/queues/entries/${entryId}/no-show`),

  recallCustomer: (entryId) =>
    api.post(`/queues/entries/${entryId}/recall`),


  // ============================================================
  // 7. TEAM MANAGEMENT
  // ============================================================

  listMembers: () =>
    api.get('/staff'),

  getMember: (memberId) =>
    api.get(`/staff/${memberId}`),

  updateMember: (memberId, data) =>
    api.put(`/staff/${memberId}`, data),

  removeMember: (memberId) =>
    api.delete(`/staff/${memberId}`),


  // ============================================================
  // 8. INVITATIONS
  // ============================================================

  createInvitation: (data) =>
    api.post('/invitations', data),

  listInvitations: (params = {}) =>
    api.get('/invitations', { params }),

  resendInvitation: (id) =>
    api.post(`/invitations/${id}/resend`),

  revokeInvitation: (id) =>
    api.post(`/invitations/${id}/revoke`),


  // ============================================================
  // 9. ANALYTICS & REPORTS
  // ============================================================

  getOverview: (params = {}) =>
    api.get('/analytics/overview', { params }),

  getAnalytics: (params = {}) =>
    api.get('/analytics', { params }),

  getQueueAnalytics: (params = {}) =>
    api.get('/analytics/queues', { params }),

  getCounterAnalytics: (counterId, params = {}) =>
    api.get(`/analytics/counters/${counterId}`, { params }),

  getStaffPerformance: (params = {}) =>
    api.get('/analytics/staff-performance', { params }),


  // ============================================================
  // 10. AUDIT LOGS
  // ============================================================

  getAuditLogs: (params = {}) =>
    api.get('/audit-logs', { params }),


  // ============================================================
  // 11. NOTIFICATIONS
  // ============================================================

  getNotifications: (params = {}) =>
    api.get('/notifications', { params }),

  markNotificationRead: (notificationId) =>
    api.patch(`/notifications/${notificationId}/read`),

  markAllNotificationsRead: () =>
    api.patch('/notifications/read-all'),


  // ============================================================
  // 12. DASHBOARD / OPERATIONS
  // ============================================================

  getDashboardSummary: () =>
    api.get('/analytics/overview'),

  getOperationalSummary: () =>
    api.get('/analytics/operations'),

};

export default orgWorkspaceApi;
