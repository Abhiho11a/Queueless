import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

/**
 * Phase 2.7 — Authenticated browser E2E (Playwright).
 *
 * Playwright-managed isolated stack. `webServer` launches BOTH services:
 *
 *   1. Isolated backend  — `node scripts/e2e-server.cjs` (MongoMemoryServer,
 *      NODE_ENV=test, test JWT secret, ENFORCED membership auth) on :5055.
 *   2. Frontend           — Vite dev (`npm run dev -- --host 127.0.0.1
 *      --port 5174 --strictPort`) on :5174, proxying `/api` to the backend;
 *      Socket.IO also uses the same-origin Vite proxy.
 *
 * No production URL/credentials are referenced. `reuseExistingServer: false`
 * guarantees a fresh isolated stack for every run and that Playwright tears
 * both processes down afterwards (no reliance on persistent shell jobs).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.resolve(__dirname, '..');            // client/
const SERVER_DIR = path.resolve(CLIENT_DIR, '..', 'server'); // server/

const BACKEND_PORT = 5055;  // 5000 is occupied by a stale isolated backend that cannot be terminated here
const FRONTEND_PORT = 5174;
const BASE_URL = `http://127.0.0.1:${FRONTEND_PORT}`;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;

export default defineConfig({
  testDir: path.join(__dirname, 'specs'),
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],

  webServer: [
    {
      // Isolated backend (MongoMemoryServer only, never production).
      command: `node scripts/e2e-server.cjs`,
      cwd: SERVER_DIR,
      url: `${BACKEND_URL}/api/health`,
      reuseExistingServer: false,
      // First run downloads the MongoDB binary for MongoMemoryServer (~600MB),
      // which can take several minutes; subsequent runs reuse the cache and
      // start quickly. A generous timeout avoids killing the backend mid-
      // download on a cold cache.
      timeout: 360_000,
      env: {
        NODE_ENV: 'test',
        PORT: String(BACKEND_PORT),
        JWT_SECRET: 'e2e_jwt_secret_queueless_not_for_production',
        MEMBERSHIP_AUTH_MODE: 'ENFORCED',
        INVITATION_PREVIEW_ENABLED: 'false',
        // Optional: when CI provides an isolated external MongoDB (replica set),
        // pass it through so E2E does not depend on MongoMemoryServer binary download.
        ...(process.env.TEST_DB_MODE ? { TEST_DB_MODE: process.env.TEST_DB_MODE } : {}),
        ...(process.env.TEST_MONGODB_URI ? { TEST_MONGODB_URI: process.env.TEST_MONGODB_URI } : {}),
        // The workflow also exposes a standalone URI for backend fallback tests;
        // E2E must use the replica set for real transaction behavior.
        TEST_MONGODB_STANDALONE_URI: '',
      },
    },
    {
      // The CI preview serves a prebuilt client to avoid on-demand module
      // reloads while a browser is navigating. Local E2E still uses Vite dev.
      command: `npm run ${process.env.E2E_PREBUILT === "1" ? "preview" : "dev"} -- --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      cwd: CLIENT_DIR,
      url: `${BASE_URL}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        // Override any developer .env values so E2E REST/socket traffic can
        // only reach the isolated backend (never a deployed environment).
        VITE_API_URL: BACKEND_URL,
        VITE_API_PROXY_TARGET: BACKEND_URL,
        VITE_SOCKET_URL: BASE_URL,
      },
    },
  ],
});
