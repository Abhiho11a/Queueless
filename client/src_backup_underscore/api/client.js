import axios from 'axios';
import { isWorkspaceRefreshError, WORKSPACE_MEMBERSHIP_KEY } from '../utils/workspaceRefresh';

const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach token & tenant if available
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('queueless_token');
    const tenantId = localStorage.getItem('queueless_tenant_id');
    const workspace = localStorage.getItem('queueless_workspace');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (tenantId) {
      config.headers['x-tenant-id'] = tenantId;
    }
    if (workspace) {
      config.headers['x-workspace'] = workspace;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: extract data or throw formatted message.
// Workspace-token expiry (BUG-20): on the specific 403s the membership
// middleware returns for an expired/stale workspace context, transparently
// re-select the stored membership once and retry the original request.
api.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const status = error.response?.status || 500;
    const message =
      error.response?.data?.message ||
      error.message ||
      'Unable to connect to QueueLess servers. Please check your network.';
    const config = error.config;

    if (
      config &&
      !config._workspaceRetried &&
      !config._workspaceRefresh &&
      isWorkspaceRefreshError(status, message)
    ) {
      const membershipId = localStorage.getItem(WORKSPACE_MEMBERSHIP_KEY);
      if (membershipId) {
        try {
          const refreshed = await api.post(
            '/me/workspace',
            { membershipId },
            { _workspaceRefresh: true }
          );
          const token = refreshed?.data?.workspaceToken;
          if (token) {
            localStorage.setItem('queueless_workspace', token);
            config._workspaceRetried = true;
            return api.request(config);
          }
        } catch {
          // Fall through: clear the stale context and surface the 403.
        }
        localStorage.removeItem('queueless_workspace');
        localStorage.removeItem(WORKSPACE_MEMBERSHIP_KEY);
      }
    }

    // Global session expiry (L-10): any other 401 means the bearer token is
    // rejected everywhere — clear local auth state and let the app surface
    // the login screen. One retry flag prevents loops.
    if (
      config &&
      status === 401 &&
      !config._authRetried &&
      !config._workspaceRefresh
    ) {
      config._authRetried = true;
      try {
        localStorage.removeItem('queueless_token');
        localStorage.removeItem('queueless_user');
        localStorage.removeItem('queueless_tenant_id');
        localStorage.removeItem('queueless_workspace');
        localStorage.removeItem(WORKSPACE_MEMBERSHIP_KEY);
      } catch (_) {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('queueless-auth-expired'));
      }
    }

    return Promise.reject({
      status,
      message,
      data: error.response?.data,
    });
  }
);

export default api;
