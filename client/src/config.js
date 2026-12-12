const isProduction = import.meta.env.PROD;

const normalizeOrigin = (value, variableName, allowApiSuffix = false) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`[QueueLess config] ${variableName} must be an absolute backend URL.`);
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`[QueueLess config] ${variableName} must be an absolute backend URL.`);
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    (isProduction && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`[QueueLess config] ${variableName} must be an ${isProduction ? 'HTTPS' : 'HTTP(S)'} backend origin.`);
  }

  const path = url.pathname.replace(/\/+$/, '');
  const remainingPath = allowApiSuffix ? path.replace(/(?:\/api)+$/i, '') : path;
  if (remainingPath) {
    throw new Error(`[QueueLess config] ${variableName} must contain only the backend origin${allowApiSuffix ? ' (an optional /api suffix is allowed)' : ''}.`);
  }

  return url.origin;
};

const configuredApiUrl =
  import.meta.env.VITE_API_URL?.trim() ||
  import.meta.env.VITE_API_BASE_URL?.trim();
const configuredSocketUrl = import.meta.env.VITE_SOCKET_URL?.trim();

if (isProduction && !configuredApiUrl) {
  throw new Error('[QueueLess config] VITE_API_URL is required for production builds.');
}
if (isProduction && !configuredSocketUrl) {
  throw new Error('[QueueLess config] VITE_SOCKET_URL is required for production builds.');
}

let apiOrigin = null;
if (configuredApiUrl) {
  if (configuredApiUrl.startsWith('/')) {
    const relativePath = configuredApiUrl.replace(/\/+$/, '').replace(/(?:\/api)+$/i, '');
    if (isProduction || relativePath) {
      throw new Error('[QueueLess config] Production VITE_API_URL must be an absolute backend origin.');
    }
  } else {
    apiOrigin = normalizeOrigin(configuredApiUrl, 'VITE_API_URL', true);
  }
}

export const API_ORIGIN = apiOrigin;
export const API_BASE_URL = apiOrigin ? `${apiOrigin}/api` : '/api';
const socketOrigin = configuredSocketUrl
  ? normalizeOrigin(configuredSocketUrl, 'VITE_SOCKET_URL')
  : undefined;

if (isProduction && socketOrigin !== apiOrigin) {
  throw new Error('[QueueLess config] VITE_SOCKET_URL must use the same Render origin as VITE_API_URL.');
}

export const SOCKET_URL = socketOrigin;
