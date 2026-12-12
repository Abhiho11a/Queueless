// Centralized API & Socket.IO URL configuration for the frontend.
//
// In development, Vite proxies `/api` to the backend, so no hardcoded
// localhost is needed. For direct connections (or deployments without a proxy),
// set VITE_API_URL and VITE_SOCKET_URL in client/.env.
//
// NEVER put MongoDB URIs or backend secrets in these variables — they are
// visible in the browser bundle.

const apiBase =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  '/api';
const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;

export const API_BASE_URL = apiBase;
export const SOCKET_URL = socketUrl;
