# QueueLess Deployment

This repository is prepared for a Netlify frontend, a Render web service, MongoDB Atlas, and Socket.IO on the same Render service. No application routes, API contracts, authorization rules, or queue behavior are changed by this deployment setup.

## A. Repository structure

- `client/` is the Netlify site root. Its Vite production output is `client/dist/`.
- `server/` is the Render Node.js web service root. Express and Socket.IO share the same HTTP listener.
- There is no root package manifest or deployment-time folder restructuring.

## B. Netlify configuration

1. Connect the repository to Netlify.
2. Set **Base directory** to `client`.
3. Use **Build command** `npm run build` and **Publish directory** `dist`.
4. `client/netlify.toml` configures those values, Node.js `22.12.0`, and the SPA fallback to `index.html`. The fallback keeps existing React Router URLs working on direct visits and refreshes; no API proxy is configured.
5. Add these required site environment variables before building:

   | Variable | Value |
   | --- | --- |
   | `VITE_API_URL` | Render backend origin, e.g. `https://<service>.onrender.com` (no `/api` needed) |
   | `VITE_SOCKET_URL` | Same Render backend origin |

   These are public browser configuration, not secrets. Production builds fail with a clear error if either is missing or points at localhost. URL normalization removes trailing slashes and any repeated trailing `/api` suffix before the client appends exactly one `/api`.
   Both values must resolve to the same Render origin because Express and Socket.IO run on the same service.

## C. Render configuration

Create one **Web Service** manually; no Blueprint or additional service is needed.

- **Root directory:** `server`
- **Build command:** `npm ci`
- **Start command:** `npm start` (runs `node src/server.js`; does not use nodemon)
- **Health-check path:** `/api/health/ready`
- **Node.js:** `22.12.0` from `server/.node-version`
- Render supplies `PORT`. The service listens on `0.0.0.0` using that value.
- Socket.IO is attached to this same HTTP server; Render terminates external TLS.

Set the following required environment variables in Render:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Unique random secret, at least 64 characters |
| `CLIENT_URL` | Deployed Netlify site origin, e.g. `https://<site>.netlify.app` |
| `CORS_ORIGIN` | Same frontend origin; comma-separated origins are supported |

Recommended: set `TRUST_PROXY=1` for Render's single reverse-proxy hop so client IP-based rate limits see the original client address. The application rejects blanket `TRUST_PROXY=true`; only set the hop count or explicit trusted proxy IP/CIDR values that match the deployment.

`PORT` is platform-provided and usually should not be set manually. SMTP is optional; if used, configure all six SMTP variables listed in the environment reference below together. Do not enable invitation preview in production.

## D. MongoDB Atlas

1. Create/use the existing QueueLess Atlas cluster and database. No database or collection is automatically provisioned by this deployment configuration.
2. Create a least-privilege database user for the application.
3. Add Render's outbound IP addresses to the Atlas network access list. Prefer fixed outbound IPs where available; do not broaden access to all IPs unless that is an intentional, reviewed tradeoff.
4. Store the URI only in Render's `MONGODB_URI` secret setting. URL-encode special characters in the username/password. Never put the URI in Netlify, source files, or logs.
5. Production startup requires `MONGODB_URI` and refuses local MongoDB addresses. The server connects before it listens and exits on initial connection failure. Atlas connectivity cannot be verified until the real Render secret and Atlas network access are configured.
6. No migration or seed script was run. Review the existing membership/index migration procedures and database state before changing authorization mode or applying migrations. Do not run demo seeding against production. The existing Super Admin bootstrap script requires an explicit email; its printed setup link is labeled development-only, so establish and verify a secure production activation procedure before using it.

## E. Socket.IO and authentication

- Set `VITE_SOCKET_URL` to the Render service origin, not the Netlify origin. Browser HTTPS connections negotiate secure WSS for WebSocket transport; polling remains enabled as the handshake/fallback transport.
- Configure the same deployed Netlify origin in Render's `CORS_ORIGIN`. Express and Socket.IO use the same normalized allowlist; unauthorized browser origins are rejected. The existing allowed headers include `Authorization`, `x-tenant-id`, and `x-workspace`.
- The existing client uses bearer JWTs in `Authorization` headers and in the Socket.IO auth handshake. No cookie-based login or cross-site cookie dependency was found; `withCredentials` is not required for the existing bearer-token flow. Authorization and workspace/tenant checks remain application responsibilities and are unchanged by CORS.
- The client retries Socket.IO connections up to 15 times with a 1–5 second delay range, retains polling fallback, and restores active room subscriptions after reconnect. A Render restart/cold start can interrupt live connections; the client reconnects according to this existing policy.
- Preserve the existing `MEMBERSHIP_AUTH_MODE`. It defaults to `LEGACY`; use `ENFORCED` only after membership records and required scopes have been verified/backfilled. CORS is not an authorization control.

## F. Deployment order

1. Prepare Atlas: database user, network access, and the application connection string.
2. Create the Render Web Service with root `server`, build `npm ci`, start `npm start`, and health check `/api/health/ready`. Set the required backend secrets and `NODE_ENV=production`.
3. Wait for Render's first successful start and copy its service origin.
4. Configure Netlify's `VITE_API_URL` and `VITE_SOCKET_URL` with that Render origin.
5. Deploy the frontend and copy its Netlify origin.
6. Update Render's `CLIENT_URL` and `CORS_ORIGIN` to the Netlify origin (include any additional approved frontend origins as a comma-separated list).
7. Redeploy/restart the Render service after changing those values. If the Netlify values changed after building, redeploy Netlify as well.
8. Run the production smoke checks below, including a direct dashboard refresh, customer-facing QR destination, API login, and live Socket.IO queue tracking.

## G. Environment variable reference

All server variables below use names already read by the application or its one-time bootstrap/operations scripts.

| Variable | Platform | Required? | Purpose | Safe example | Sensitive? |
| --- | --- | --- | --- | --- | --- |
| `VITE_API_URL` | Netlify | Required | Backend origin for REST API | `https://<service>.onrender.com` | No |
| `VITE_SOCKET_URL` | Netlify | Required | Backend origin for Socket.IO | `https://<service>.onrender.com` | No |
| `VITE_API_BASE_URL` | Netlify | Legacy optional | Backward-compatible API setting; prefer `VITE_API_URL` | `https://<service>.onrender.com/api` | No |
| `VITE_API_PROXY_TARGET` | Local client only | Optional | Vite dev proxy target for `/api` and `/socket.io` | `http://localhost:5000` | No |
| `NODE_ENV` | Render | Required | Production validation/security mode | `production` | No |
| `PORT` | Render | Platform-provided | HTTP listener port | Render-assigned | No |
| `MONGODB_URI` | Render | Required | Atlas connection | `mongodb+srv://<user>:<password>@<cluster>/queueless` | Yes |
| `JWT_SECRET` | Render | Required | Signs/verifies existing JWTs; production requires 64+ characters | Generate a unique 64+ character secret | Yes |
| `CLIENT_URL` | Render | Required | Trusted frontend URL used for invitations and QR links | `https://<site>.netlify.app` | No |
| `CORS_ORIGIN` | Render | Required | Allowed frontend origin(s), comma-separated | `https://<site>.netlify.app` | No |
| `TRUST_PROXY` | Render | Recommended | Trusted proxy hop count/IP configuration for client IP handling | `1` when verified for Render | No |
| `MEMBERSHIP_AUTH_MODE` | Render | Optional | Existing membership authorization mode | `LEGACY` (default); `ENFORCED` only after data is ready | No |
| `JWT_EXPIRES_IN` | Render | Optional | Existing JWT lifetime | `7d` | No |
| `INVITATION_TOKEN_TTL_HOURS` | Render | Optional | Invitation expiry | `72` | No |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `MAILER_PROVIDER` | Render | Optional, all-or-none | Send invitation email | Provider-issued SMTP settings | `SMTP_PASS` is |
| `API_RATE_LIMIT_WINDOW_MS`, `API_RATE_LIMIT_MAX`, `STRICT_RATE_LIMIT_MAX`, `BOOKING_RATE_LIMIT_MAX` | Render | Optional | Existing request-rate limit tuning | `900000`, `300`, `30`, `60` | No |
| `SOCKET_PING_TIMEOUT`, `SOCKET_PING_INTERVAL` | Render | Optional | Socket.IO heartbeat tuning in milliseconds | `30000`, `10000` | No |
| `INVITATION_PREVIEW_ENABLED` | Local development only | Optional | Development-only invitation preview; must not be true in production | `false` | No |
| `SUPER_ADMIN_EMAIL` | One-time bootstrap only | Optional for script | Initial Super Admin email when running `npm run superadmin:bootstrap` | `admin@example.com` | No |
| `SUPER_ADMIN_NAME` | One-time bootstrap only | Optional for script | Initial Super Admin display name | `Platform Super Admin` | No |

`server/.env.example` documents the current server settings. `client/.env.example` documents public frontend settings. Example values are placeholders; never use them as production credentials. Do not leave one-time bootstrap variables in the long-running service environment.

## H. Hosting limits and operational notes

- Free Render plans may cold-start after inactivity and can have slower first requests. Do not send artificial keep-alive traffic to evade plan limits.
- Restarts/deploys interrupt active Socket.IO clients. Existing reconnect and room-restoration behavior is retained.
- Presence/viewer tracking and connected Socket.IO rooms/sockets are held in process memory. They are transient and reset on process restart; persistent queue/business records use MongoDB.
- Server source review found no application dependency on local filesystem persistence. The only recurring timers are stale-presence cleanup and socket-access revalidation; they run inside the service process and are stopped during graceful shutdown.
- The current deployment is intentionally single-instance. Multiple backend instances would need a Socket.IO adapter/shared coordination for broadcasts, room authorization revocation, and process-local presence state. No Redis or distributed adapter is configured.

## I. Production smoke checks and troubleshooting

After deployment, verify `/api/health/ready` returns HTTP 200, sign in with existing customer/admin/staff/Super Admin accounts, refresh protected and nested routes directly, open a generated QR link, book/track a token, and exercise Staff Call Next/Complete Service while checking real-time updates.

- **Route refresh returns 404:** confirm Netlify base is `client`, publish is `dist`, and `client/netlify.toml` is included in the deployed branch.
- **Requests target localhost:** check Netlify's `VITE_API_URL` and `VITE_SOCKET_URL`, then trigger a fresh frontend build. Vite variables are embedded at build time.
- **API returns 404:** inspect the browser request URL; it must be `<Render origin>/api/...`, not Netlify `/api/api/...`. Use `VITE_API_URL` as the backend origin (without `/api`); trailing slashes and repeated API suffixes are normalized.
- **CORS/preflight errors:** ensure the exact Netlify origin (scheme and hostname, no path) is in Render `CORS_ORIGIN`; update `CLIENT_URL` too for generated links. Check `Authorization`/`x-workspace` request headers and redeploy Render after edits.
- **Socket.IO fails or WebSocket upgrade fails:** make `VITE_SOCKET_URL` the Render HTTPS origin, check the same Netlify origin is allowed in Render, and confirm Render serves the API and Socket.IO on the same service. Polling remains enabled; do not force WebSocket-only transport.
- **MongoDB connection fails / readiness is 503:** verify Atlas credentials, URL-encode special characters, check the Atlas network access list for Render egress, and inspect Render logs without sharing the URI. Startup does not accept a missing or local production Mongo URI.
- **Render startup fails:** check `NODE_ENV=production`, `MONGODB_URI`, a strong 64+ character `JWT_SECRET`, `CLIENT_URL`, and `CORS_ORIGIN`; confirm `npm ci` and `npm start` run from `server`.
- **Authentication fails:** verify the existing account role/status and membership configuration, that bearer `Authorization` is present, and that Render's `JWT_SECRET` has not changed unexpectedly. CORS success does not grant authorization.
- **QR/invitation links point to localhost:** set `CLIENT_URL` to the deployed Netlify origin and redeploy Render. QR destinations and invitation URLs use this configured frontend URL.

No hosted deployment or Atlas connection has been performed by this repository change. Hosting account values, Atlas network access, production login credentials, and production smoke tests remain deployment-time checks.

## J. Known dependency advisory (pre-deployment)

As of this audit, `npm audit --omit=dev` reports critical advisories in the MongoDB Node.js driver (`mongodb@6.20.0`) pulled in by `mongoose@8.24.13`. The proposed automated fix is `mongoose@9`, a breaking major upgrade; do not run `npm audit fix --force` without a dedicated migration and full regression run. Until that migration is completed and verified:

- Treat the backend as staging-ready, not production-cleared.
- Keep Atlas network access restricted to the Render egress addresses.
- Prefer a non-SRV Atlas connection string where operationally feasible (it removes the SRV-redirect exposure, but not every driver advisory).
- Re-run `npm audit --omit=dev`, the 448-test backend suite, and the 24-journey Playwright suite after the upgrade.
