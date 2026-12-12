# Phase 4.1 — Critical Security Remediation

- **Date:** 2026-12-05
- **Scope:** BUG-01 (cross-tenant ticket manipulation), BUG-12 (scopeless memberships fail open), BUG-02 (known-credential Super Admin / demo credentials)
- **Status:** Implemented and verified. Full backend suite: **357 pass / 0 fail**.
- **Repository note:** This directory is **not a git repository** (`git status` → `fatal: not a git repository`). No commit/diff was produced. All changes are source edits listed below.

---

## 1. Original vulnerabilities

### BUG-01 — Cross-tenant queue-ticket manipulation
`updateEntryStatus` accepted an `organizationId` but never compared it to the ticket's organization. The only guard was a branch check that was skipped entirely when the caller had no membership scope, an org-wide scope, or an empty branch list.

Combined with:
- public self-registration as `STAFF` / `ORGANIZATION_ADMIN` (`auth.service.js`),
- LEGACY membership mode passing users without memberships straight through (`membership.middleware.js`),
- `callNext` claiming a `QueueEntry` by `serviceId` without an organization filter,

a self-registered or cross-tenant staff caller could cancel/complete/skip/recall another tenant's tickets. Org-wide and scopeless memberships remained exposed even in ENFORCED mode.

### BUG-12 — Scopeless memberships fail open
Several authorization checks treated `branches: []` as "unrestricted":
- `membership.service.js` `assertBranchInScope` was a no-op for an empty branch list.
- Queue service scope checks skipped empty branch lists.
- `tenant.middleware.js` only blocked cross-tenant access when **both** caller and target org ids were present.
- Invitations for `STAFF` / `BRANCH_MANAGER` (and `SELECTED_BRANCHES` managers) could be issued and accepted with **no** `branchIds`, minting scopeless memberships.

### BUG-02 — Known-credential Super Admin / demo credentials
- `seedData.js` created `root@queueless.com / Password123!` as an `ACTIVE` `SUPER_ADMIN` with no forced password change and no production guard, and the script auto-ran on import.
- `LoginPage.jsx` hardcoded and pre-filled the same demo credentials (`admin@`, `staff@`, `root@queueless.com`) and shipped them in the production bundle.

---

## 2. Root causes

| Bug | Root cause |
|---|---|
| BUG-01 | Resource-level authorization trusted the caller's claimed org/branch context without comparing it to the ticket; empty scope meant "allow"; public registration could obtain a privileged legacy role. |
| BUG-12 | "Empty branch list" was interpreted as unrestricted instead of deniable, and invitation acceptance did not enforce required branch scope. |
| BUG-02 | Convenience demo credentials were compiled into production UI and a destructive seed script had no environment gate and provisioned a global admin with a public password. |

---

## 3. Files modified

### Server
1. `server/src/services/queue.service.js`
   - Added `resolveEntryBranchId` and fail-closed `assertEntryInScope` (org ownership + branch scope + legacy assigned-branch enforcement).
   - `updateEntryStatus` now calls `assertEntryInScope` before any state transition.
   - `callNext` fails closed on empty branch scope and filters the claimed `QueueEntry` by `organizationId: counter.organizationId`.
   - `recallEntry` now uses `assertEntryInScope` (org + branch, including legacy `assignedBranchId`).
2. `server/src/controllers/queue.controller.js`
   - Passes `req.user.assignedBranchId` into status updates and recalls for LEGACY-mode branch enforcement.
3. `server/src/services/membership.service.js`
   - `assertBranchInScope` now fails closed when `branches` is empty; requires a matching branch otherwise.
4. `server/src/middleware/tenant.middleware.js`
   - Cross-tenant guard now blocks when the caller has no organization and a target org is specified.
5. `server/src/services/invitation.service.js`
   - Rejects creating `STAFF` / `BRANCH_MANAGER` / `SELECTED_BRANCHES` manager invitations with no branch scope.
   - Rejects accepting legacy scopeless operational invitations.
6. `server/src/services/auth.service.js`
   - Public self-registration is now **CUSTOMER-only**; `STAFF`, `ORGANIZATION_ADMIN`, and `SUPER_ADMIN` self-registration return 403.
7. `server/seedData.js`
   - Added `assertSeedAllowed` — refuses production seeding unless `ALLOW_PRODUCTION_SEED=true`.
   - Removed the hardcoded Super Admin entirely (use `npm run superadmin:bootstrap`).
   - Demo admin/staff passwords come from `SEED_DEMO_PASSWORD` or a generated one-time value; accounts are created with `mustChangePassword: true`.
   - Removed password logging; no auto-run on import (`require.main === module`).
   - Exports `{ seedDemoData, assertSeedAllowed }` for tests.
8. `server/.env.example`
   - Documented `SEED_DEMO_PASSWORD` and `ALLOW_PRODUCTION_SEED`.

### Client
9. `client/src/pages/auth/LoginPage.jsx`
   - Removed `DEMO_ACCOUNTS`, credential pre-fill, and the demo role-picker; removed unused icon imports.
10. `client/src/pages/auth/RegisterPage.jsx`
    - Removed `ORG_ADMIN` / `STAFF` self-registration options and role-dependent navigation; registration is customer-only.

---

## 4. Security improvements

- **Organization ownership is mandatory** for every queue status mutation. A ticket can only be changed by a caller whose resolved organization matches the ticket's organization.
- **Branch scope fails closed.** Non-org-wide memberships with no branches are denied; scoped staff can only act within assigned branches. LEGACY staff are checked against `assignedBranchId`.
- **`callNext` cannot cross tenants** even if a counter is misconfigured with a foreign service id.
- **No public privilege escalation.** Customers can no longer self-register as staff or org admins.
- **Invitations cannot mint fail-open memberships**; acceptance re-validates branch scope for legacy invitations.
- **No known-credential Super Admin.** Seeding is blocked in production by default; demo credentials are generated/env-provided and force rotation; no passwords are printed for existing/env-provided accounts.
- **No credentials in the production bundle.** Login/registration no longer contain demo passwords or the legacy super-admin email.

---

## 5. Tests added

### `server/tests/criticalQueueAuthz.legacy.test.js` — 9 tests (LEGACY mode)
1. Legacy STAFF cannot cancel another organization's ticket.
2. Unaffiliated legacy STAFF (no organization) cannot mutate any ticket.
3. CUSTOMER cannot use the staff status route.
4. Legacy STAFF can mutate a ticket in their assigned branch.
5. Legacy STAFF cannot mutate a ticket in an unassigned branch of their own org.
6. `callNext` never claims a ticket outside the counter organization.
7. Legacy STAFF cannot call next on a counter in an unassigned branch.
8. Recall returns 404 for another organization's ticket.
9. Recall rejects an unassigned branch in the same org.

### `server/tests/criticalQueueAuthz.enforced.test.js` — 6 tests (ENFORCED mode)
1. Org-wide OWNER can mutate an own-org ticket.
2. Branch-scoped STAFF can mutate an assigned-branch ticket.
3. Branch-scoped STAFF cannot mutate an unassigned-branch ticket.
4. Scopeless STAFF membership cannot mutate an own-org ticket.
5. Membership of another tenant cannot mutate a foreign ticket.
6. CUSTOMER without membership is rejected.

### `server/tests/auth.test.js` — 2 tests added (file total 20)
- Rejects `STAFF` self-registration (403, no user created).
- Rejects `ORGANIZATION_ADMIN` self-registration (403, no user created).

### `server/tests/seedHardening.test.js` — 5 tests
- Production seeding refused by default.
- Explicit production override permitted.
- Non-production environments permitted.
- Seed source contains no `Password123!` or `root@queueless.com`.
- End-to-end seed: admin/staff use the configured password, `mustChangePassword=true`, and no legacy Super Admin is created.

### `client/tests/noHardcodedDemoCredentials.test.js` — 3 tests
- No `Password123!` anywhere in `client/src`.
- No `root@queueless.com` reference in `client/src`.
- `LoginPage` no longer defines `DEMO_ACCOUNTS` or the pre-fill text.

---

## 6. Exact test execution results

| Check | Command | Result |
|---|---|---|
| Full backend suite | `cd server; npm test` | **357 tests, 357 pass, 0 fail, 0 skipped** (299.9 s) |
| LEGACY queue authz | `node --test --test-concurrency=1 tests/criticalQueueAuthz.legacy.test.js` | **9/9 pass** |
| ENFORCED queue authz | `node --test --test-concurrency=1 tests/criticalQueueAuthz.enforced.test.js` | **6/6 pass** |
| Auth suite | `node --test --test-concurrency=1 tests/auth.test.js` | **20/20 pass** |
| Seed hardening | `node --test --test-concurrency=1 tests/seedHardening.test.js` | **5/5 pass** |
| Queue engine + appointments | `node --test --test-concurrency=1 tests/queueEngine.test.js tests/appointment.test.js` | **16/16 pass** |
| Invitation + membership auth | `node --test --test-concurrency=1 tests/invitation.test.js tests/membershipAuth.test.js` | **69/69 pass** |
| Client unit + static guard | `cd client; node --test tests/workspaceResolver.test.js tests/noHardcodedDemoCredentials.test.js` | **26/26 pass** |
| Client lint | `cd client; npm run lint` | **exit 0, 0 errors, 40 warnings** (pre-existing) |
| Client build | `cd client; npm run build` | **success**, built in 3.78 s |
| Syntax checks | `node --check` on all modified server files | **all pass** |

Prior full-suite baseline was 335 tests; this change adds **22 backend tests** (357 total).

Proof the original exploit is blocked: test #1 (LEGACY) and test #5 (ENFORCED) reproduce a cross-tenant PATCH and now assert **403** with the ticket unchanged; test #4 (ENFORCED) reproduces a scopeless membership and asserts **403**.

---

## 7. Remaining risks

1. **Existing data is not migrated.** A database previously seeded with `Password123!` still contains those passwords and a `root@queueless.com` account. Treat any seeded database as compromised and rotate credentials. The new seed cannot reset an existing account's password.
2. **Legacy users created before this change** may still be `ACTIVE` with known demo passwords; they are not downgraded automatically.
3. **Demo accounts still exist in local development** by design, now with env/generated passwords and `mustChangePassword=true`. Production seeding is refused unless explicitly overridden.
4. **ENFORCED rollout is still not the local default.** `server/.env.example` remains `MEMBERSHIP_AUTH_MODE=LEGACY`; the fixes fail closed at the resource layer regardless of mode, but SHADOW/ENFORCED should be enabled per the rollout plan.
5. **Super Admin queue operations remain blocked** by the platform permission set (audit BUG-18). This change does not broaden platform permissions.
6. **Not a git repository** — no commit history or diff artifact exists for review. Recommend initializing version control before further remediation.
7. `JWT_SECRET` rotation/strength and other deployment-config items from the audit are unchanged.

---

## 8. Findings not yet fixed

The following audit findings remain open (Phase 1 intentionally covers only BUG-01, BUG-12, BUG-02):

- **High:** BUG-03 (PII broadcast to anonymous socket rooms), BUG-04 (unauthenticated QR + Origin trust), BUG-05 (socket payload crash DoS), BUG-06 (password change does not revoke sessions), BUG-07 (admin/seed-created staff cannot enter the staff console — no membership/assignment is created), BUG-08 (UTC-only dates / no branch timezone), BUG-09 (unescaped directory regex + unbounded pagination).
- **Medium:** BUG-10 to BUG-24 (queue-join races, non-atomic transitions, `callNext` abandoning served tickets, joins allowed for inactive/suspended services, guest cancel token bug, counter cross-tenant references, org-deletion orphans, guard ordering for membership-only roles, super-admin queue access, invitation scope leaks, 15-minute workspace token expiry, error/validation leakage, stale staff console, phone identity normalization, deleted-service crash).
- **Low:** L-01 to L-18 (analytics distortion, notification pagination, presence inaccuracies, audit ordering, mailer injection, staff deactivation completeness, health endpoint, bootstrap token handling, dead code, lint debt, doc links, deployment ambiguities).

These should be addressed in the next remediation phase after this security baseline is deployed and verified in staging.
