# Phase 4.2 — High-Priority Security Remediation

- **Date:** 2026-12-05
- **Scope:** BUG-03 (PII broadcast to anonymous socket rooms), BUG-04 (QR phishing via Origin trust), BUG-05 (socket malformed-payload crash), BUG-06 (password change not revoking sessions)
- **Status:** Implemented and verified. Full backend suite: **373 pass / 0 fail**.
- **Repository note:** This directory is **not a git repository**; no commit/diff artifact exists. No production/staging database was accessed; no migration or deployment script was run. No existing tests were deleted or weakened (the two QR tests in `analytics_qr.test.js` now send the admin token the hardened endpoint requires).

---

## 1. Original vulnerabilities

### BUG-03 — Customer PII broadcast to anonymous public socket rooms
`emitTokenCalled` and `emitTicketUpdated` emitted the full `QueueEntry` document to the public `service:<id>` room, which any anonymous socket may join. `targetRoom`/public payloads therefore leaked every ticket's `customerName`, `customerPhone`, `customerEmail`, and `notes` (plus `customerId`) to unauthenticated viewers.

### BUG-04 — QR phishing via untrusted Origin
Both QR endpoints were unauthenticated, and the service built the QR destination from the request's `Origin`/`Referer` header. Anyone could request a printable QR for any service with `Origin: https://evil.example` and obtain a data URL + `targetUrl` pointing at a look-alike join flow.

### BUG-05 — Malformed socket payloads crash the server
Presence handlers destructured `payload` (default `{}` only covers `undefined`) **before** the try block, so `null`/non-object payloads threw synchronously; the heartbeat handler had no try/catch; and the async `join_room` handler awaited authorization with no try/catch. Socket.IO does not catch handler promise rejections, so any of these could terminate the process (unauthenticated remote DoS).

### BUG-06 — Password change did not revoke existing sessions
`changePassword` saved the new password and issued a fresh token but never incremented `sessionVersion`. Tokens issued earlier — including on other devices or stolen ones — stayed valid for up to `JWT_EXPIRES_IN` on HTTP and socket handshakes, and live sockets kept their authenticated subscriptions. (Only explicit logout bumped `sessionVersion`.)

---

## 2. Root causes

| Bug | Root cause |
|---|---|
| BUG-03 | One payload shape served both the anonymous public room and the private ticket room; the full Mongoose document (minus `__v`) was broadcast. |
| BUG-04 | Convenience header-based base-URL resolution + no authentication/authorization on a printable-asset endpoint. |
| BUG-05 | Payload-shape validation relied on a default parameter; async socket handlers lacked error containment. |
| BUG-06 | Session-version revocation existed (`sv` claim, checked on every HTTP request and socket handshake) but the password-change path never bumped it; workspace tokens were not bound to it at all. There are no refresh tokens in this design — `sessionVersion` is the revocation mechanism. |

---

## 3. Files modified

### Server
1. `server/src/sockets/queueEvents.js`
   - Added explicit DTO builders: `toPublicQueueEntry` / `toPublicCounter` (PII-free allowlists for the anonymous `service:<id>` room), `toPrivateQueueEntry` / `toPrivateCounter` (operational details for the owner/staff `ticket:<id>` room), and `toPublicQueueState` (allowlisted aggregate keys for `queue:state_changed`).
   - `queue:token_called` and `queue:ticket_updated` now carry the public DTO; `ticket:called` / `ticket:updated` carry the private DTO. `trackTokenHash` is excluded from every payload shape. Event names and the `entry.tokenNumber` / `entry.status` / `counter.counterNumber` keys clients may read are preserved.
2. `server/src/sockets/presenceSocket.js`
   - Added `asObjectPayload` / `asServiceId` / `asTabId` validators; join/leave/heartbeat validate shape before touching the payload, join errors are emitted as `service:viewer:error`, and heartbeat is wrapped in try/catch.
3. `server/src/config/socket.js`
   - `join_room` and `leave_room` handlers are wrapped in try/catch (generic client-facing error, message-only server log).
   - Handshake now records `socket.sessionVersion` for stale-socket eviction.
4. `server/src/services/socketAccess.service.js`
   - Added `disconnectStaleUserSockets(userId, currentSessionVersion)`: emits `session_revoked` and disconnects local sockets whose handshake `sv` no longer matches. Instance-local, consistent with the existing Phase 2.7 revocation design.
5. `server/src/services/auth.service.js`
   - `changePassword` now selects `+sessionVersion`, increments it, saves, evicts stale sockets, and only then generates the replacement token (current device stays signed in; every earlier token is revoked on HTTP, socket handshake, and socket eviction).
   - `revokeUserSessions` (logout) also evicts stale sockets for consistency.
6. `server/src/services/membership.service.js`
   - `signWorkspaceToken` now binds the user's `sessionVersion` (`sv` claim); `resolveActiveMembership` fails closed when a presented workspace token's `sv` is stale (covers pre-binding tokens after the next password change/logout).
7. `server/src/routes/me.routes.js`
   - Workspace selection loads the user's current `sessionVersion` and binds it into the signed workspace token.
8. `server/src/policies/permissions.js`
   - Added `QR_GENERATE` (`qr:generate`) to platform, owner, manager, branch-manager, and staff permission sets.
9. `server/src/services/qr.service.js` (rewritten)
   - Destinations are built exclusively from the configured `CLIENT_URL` origin (`getTrustedClientBaseUrl`); request headers are never read.
   - Added `assertQrActorInScope`: platform admins allowed; otherwise the caller's resolved organization must match the resource's organization (fail closed when absent), and branch-scoped memberships must contain the resource branch (empty scope grants nothing).
   - Branding colors are validated against hex; invalid values fall back to `#0f172a` instead of throwing inside `qrcode`.
   - Missing/orphaned organization references return 404 instead of crashing on `org.slug`.
10. `server/src/controllers/qr.controller.js` (rewritten)
    - Resolves an actor context (org from membership or legacy user record, scope, platform flag) from the authenticated request; no request headers are forwarded to the service.
11. `server/src/routes/qr.routes.js` (rewritten)
    - `authenticate` + `membershipGuard(QR_GENERATE)` + legacy role check + MongoId param validators on both endpoints.
12. `server/src/validators/qr.validator.js` (new)
    - `serviceQrValidator` / `branchQrValidator` (422 on malformed ids instead of CastError 500s).
13. `server/src/server.js`
    - `unhandledRejection` logging guard registered in `startServer()` (real entrypoint only; defense-in-depth behind the hardened handlers).

### Tests
14. `server/tests/analytics_qr.test.js` — the two QR generation tests now authenticate as the org admin (endpoint requirement change; assertions unchanged).
15. `server/tests/highSecurityQr.test.js` (new, 8 tests)
16. `server/tests/highSecuritySockets.test.js` (new, 5 tests)
17. `server/tests/sessionRevocation.test.js` (new, 3 tests)

No client source files changed: current socket consumers (`useQueue`, `LiveTicketPage`, `StaffConsolePage`) react to events by refetching over authorized HTTP, and the retained public DTO keys keep their contract.

---

## 4. Security improvements

- **Public socket rooms are PII-free by construction.** Anonymous viewers receive only token number, status, sequence, timestamps, and counter number. Customer name/phone/email/notes and `customerId` exist solely in the private ticket-room DTO, whose joins remain membership/owner authorized and periodically revalidated.
- **QR destinations cannot be spoofed.** URLs derive only from server configuration; generation requires authentication, the `qr:generate` permission, and organization + branch ownership of the target resource in every membership mode.
- **Socket handlers cannot crash the process on hostile input.** Shape validation precedes destructuring, async handlers are contained, errors return generic messages, and a process-level rejection logger backs the entrypoint.
- **Password changes revoke everything else.** Other devices' tokens, the pre-change token on the changing device, live sockets authenticated under old tokens, and pre-change workspace tokens all stop working immediately; the changing device receives a fresh token bound to the new session version.

---

## 5. Tests added

### `server/tests/highSecurityQr.test.js` — 8 tests (ENFORCED)
1. Anonymous service/branch QR generation → 401.
2. CUSTOMER without membership → 403.
3. Spoofed `Origin`/`Referer` cannot change `targetUrl` (asserts configured origin + paths, absence of attacker hosts).
4. Branch QR destination also config-derived.
5. Cross-organization owner → 403.
6. Branch-scoped staff: own-branch service QR 200, other-branch QR 403.
7. Malformed id → 422; unknown id → 404.
8. Invalid stored branding color falls back (200 + PNG data URL).

### `server/tests/highSecuritySockets.test.js` — 5 tests (real sockets)
1. Unit: public DTO contains no name/phone/email/notes/customerId/trackTokenHash; private DTO excludes the token hash.
2. Anonymous client joined to the public service room receives `queue:token_called`/`queue:ticket_updated` with no PII, correct token/status/counter.
3. Ticket owner in the private room receives the operational DTO.
4. Malformed presence payloads (`null`, string, number, array, wrong-typed/empty serviceId, `{}`) yield `service:viewer:error`; leave/heartbeat hostile payloads are no-ops; a subsequent valid join succeeds.
5. Malformed `join_room` payloads yield `room_error`; a subsequent valid join succeeds.

### `server/tests/sessionRevocation.test.js` — 3 tests (ENFORCED)
1. Two logins (device A/B) both work; after A changes password, B → 401, old A token → 401, new token → 200; old password login → 401, new password → 200.
2. A live socket authenticated with the pre-change token receives `session_revoked` and is disconnected.
3. A workspace token minted before a password change → 403 on a membership-guarded route afterwards; a freshly selected workspace works.

---

## 6. Exact test execution results

| Check | Command | Result |
|---|---|---|
| Full backend suite | `cd server; npm test` | **373 tests, 373 pass, 0 fail, 0 skipped** (285.3 s) |
| QR security (new) | `node --test --test-concurrency=1 tests/highSecurityQr.test.js` | **8/8 pass** |
| Socket security (new) | `node --test --test-concurrency=1 tests/highSecuritySockets.test.js` | **5/5 pass** |
| Session revocation (new) | `node --test --test-concurrency=1 tests/sessionRevocation.test.js` | **3/3 pass** |
| Analytics + QR (updated) | `tests/analytics_qr.test.js` (in combined run) | pass |
| Auth / presence / onboarding | `tests/auth.test.js tests/presence.test.js tests/onboardingSecurity.test.js` (combined) | **38/38 pass** |
| Socket e2e / membership / workspace | `tests/socket_e2e.test.js tests/membershipAuth.test.js tests/orgWorkspace.test.js` | **60/60 pass** |
| Queue / appointments / invitations / security / Phase 4.1 authz | `tests/queueEngine.test.js tests/appointment.test.js tests/invitation.test.js tests/security.test.js tests/criticalQueueAuthz.legacy.test.js tests/criticalQueueAuthz.enforced.test.js` | **81/81 pass** |
| Client unit + static guard | `cd client; node --test tests/workspaceResolver.test.js tests/noHardcodedDemoCredentials.test.js` | **26/26 pass** |
| Client lint | `cd client; npm run lint` | **exit 0, 0 errors, 40 warnings** (pre-existing) |
| Client build | `cd client; npm run build` | **success** (2.35 s) |
| Syntax checks | `node --check` on all modified server files | **all pass** |

Prior full-suite baseline was 357 tests; this change adds **16 backend tests** (373 total). No failures occurred at any point in the final runs; no tests were skipped, removed, or weakened.

---

## 7. Remaining risks

1. **Public rooms remain anonymous by design** for aggregate board data (token numbers/statuses are public queue information). The public DTO still includes the entry `_id` for staff refetch correlation; `customerId` was removed. Presence counts remain per-instance in-memory (audit L-03) and are unchanged.
2. **Socket eviction is instance-local.** On multi-instance deployments, stale sockets on other instances are still rejected at their next HTTP request / reconnect handshake; pushing eviction across instances needs a shared bus (same limitation documented for Phase 2.7 room revocation).
3. **Pre-binding workspace tokens** (minted before this deploy, no `sv` claim) are treated as `sv = 0`: they remain usable until their 15-minute expiry only while the user's `sessionVersion` is still 0, and die at the next password change/logout. New tokens always embed the claim.
4. **QR generation is now authenticated.** Any external (non-repo) integration generating QRs anonymously must now present a staff/admin token; the in-repo QrDeskPage already uses the authenticated API client. Customers scanning printed QRs are unaffected (public join pages unchanged).
5. **Invitation-acceptance password setting** (new-user registration path in `invitation.service.js`) does not bump `sessionVersion`; it creates/activates accounts rather than changing an existing password. Recommend auditing it in the next phase alongside BUG-07.
6. **Not a git repository** — no commit/diff artifact; recommend initializing version control before further remediation.

---

## 8. Findings not yet fixed

Phase 4.2 intentionally covers only BUG-03, BUG-04, BUG-05, BUG-06. Still open from the original audit:

- **High:** BUG-07 (admin/seed-created staff cannot enter the staff console — no membership/assignment created), BUG-08 (UTC-only dates, no branch timezone), BUG-09 (unescaped directory regex + unbounded pagination).
- **Medium:** BUG-10–BUG-24 (queue-join races, non-atomic transitions, `callNext` abandoning served tickets, joins allowed for inactive/suspended services, guest cancel token omission in the client, counter cross-tenant references, org-deletion orphans, guard ordering for membership-only roles, super-admin queue access, invitation scope leaks/defaults, 15-minute workspace expiry UX, error/validation leakage, stale staff console state, guest phone normalization, deleted-service crash).
- **Low:** L-01–L-18 (analytics window distortion, notification pagination, presence accuracy, audit ordering, mailer injection, deactivation completeness, health endpoint, bootstrap output, dead code, lint debt, broken doc links, deployment ambiguities).

Phase 4.3 should not start until this baseline is deployed and verified in staging.
