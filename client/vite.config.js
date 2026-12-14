
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiUrl = env.VITE_API_URL || env.VITE_API_BASE_URL;
  const socketUrl = env.VITE_SOCKET_URL;

  if (command === 'build' && mode === 'production') {
    for (const [name, value] of [['VITE_API_URL', apiUrl], ['VITE_SOCKET_URL', socketUrl]]) {
      if (!value) {
        throw new Error(`[QueueLess build] ${name} is required for production builds.`);
      }

      let url;
      try {
        url = new URL(value.trim());
      } catch {
        throw new Error(`[QueueLess build] ${name} must be an absolute HTTP(S) backend URL.`);
      }
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase()) ||
        url.hostname.toLowerCase().endsWith('.localhost')
      ) {
        throw new Error(`[QueueLess build] ${name} must point to the deployed backend, not localhost.`);
      }
      const path = url.pathname.replace(/\/+$/, '');
      const allowedPath = name === 'VITE_API_URL' ? path.replace(/(?:\/api)+$/i, '') : path;
      if (allowedPath) {
        throw new Error(`[QueueLess build] ${name} must be a backend origin${name === 'VITE_API_URL' ? ' (an optional /api suffix is allowed)' : ''}.`);
      }
    }
    if (new URL(apiUrl.trim()).origin !== new URL(socketUrl.trim()).origin) {
      throw new Error('[QueueLess build] VITE_SOCKET_URL must use the same Render origin as VITE_API_URL.');
    }
  }
  const proxyTarget = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:5000';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          secure: false,
        },
        '/socket.io': {
          target: proxyTarget,
          ws: true,
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            if (id.includes('node_modules')) {
              return 'vendor';
            }
          },
        },
      },
    },
  };
})
