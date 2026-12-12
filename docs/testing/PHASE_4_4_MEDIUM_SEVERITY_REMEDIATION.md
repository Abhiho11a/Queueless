# Phase 4.4 — Medium Severity Bug Remediation

- **Date:** 2026-12-05
- **Scope:** BUG-10 through BUG-24 from the original audit (BUG-12 previously fixed in Phase 4.1 and re-verified here)
- **Status:** All verified findings implemented and tested. Full backend suite: **417 pass / 0 fail**. Client: **38/38 tests**, lint exit 0 (40 pre-existing warnings), production build success.
- **Baselines preserved:** Phase 4.1–4.3 protections and tests remain intact (all pre-existing suites pass unchanged). No production/staging database was accessed; no migration/deployment script ran; no tests were deleted or weakened (fixture corrections in *new* tests only, described in §7).

---

## 1. Investigation verdicts (per finding)

| Bug | Verdict before Phase 4.4 | Action |
|---|---|---|
| BUG-10 queue-join races | **Confirmed** — read-check capacity, find-then-create queue, unretried sequence upsert (line-shifted but unchanged, incl. Phase 4.3 timezone additions) | Atomic capacity claim + compensation, queue create retry, sequence upsert retry |
| BUG-11 non-atomic transitions / drift | **Confirmed** — read-check-save, RMW counters before save, cursors never cleared, `activeTokenGroup` released on SKIPPED/NO_SHOW despite legal re-wait transitions | Atomic conditional transition, `$inc` counters after commit, cursor clearing, group released only on COMPLETED/CANCELLED |
| BUG-12 scopeless fail-open | **Already fixed in Phase 4.1** | Re-verified (criticalQueueAuthz suites pass); no change |
| BUG-13 callNext abandonment | **Confirmed** — overwrote serving ticket, forced `status='ACTIVE'`, second `save()` for metrics | Busy-counter 409 guard + explicit `force` abandonment (→SKIPPED), status preserved, conditional metric/counter/queue updates |
| BUG-14 join ignores status | **Confirmed** — only existence/appointment-only/OPEN/capacity checked | Service/branch/org status + `allowWalkIns` gates mirroring the appointment path |
| BUG-15 guest cancel 401 | **Confirmed** — `LiveTicketPage.jsx:182` (and `MyQueuePage.jsx:74`) called `cancelTicket(id)` without the stored capability token | Pass stored track token in both pages |
| BUG-16 foreign refs + org deletion | **Partially fixed in 4.1** (callNext org filter); counter validation + deletion cascade **confirmed open** | `createCounter` reference integrity; transactional full cascade (incl. appointments, reservations, entries; user refs nulled, accounts preserved) |
| BUG-17 guard ordering | **Confirmed** — `staff.routes.js` router-level legacy `authorize` before `membershipGuard`; same at analytics `/overview` | Reordered both routes (guard first; `authorize` honors membership-authorized decisions) |
| BUG-18 Super Admin desk lockout | **Confirmed** — platform permissions lacked `QUEUE_*`/`APPOINTMENT_*`; recall org-null query; appointment staff-scope false for platform | Platform granted operational permissions; resource-derived org/platform handling in queue services + appointment scope |
| BUG-19 invitation defaults/visibility | **Partially fixed in 4.1** (scopeless acceptance); `$size:0` visibility leak + ORG_WIDE default **confirmed open** | Least-privilege `SELECTED_BRANCHES` default (create + legacy acceptance fallback), visibility restricted to owned branches, UI form default aligned |
| BUG-20 workspace token expiry | **Confirmed** — 15-min JWT, client never re-selected on 403 (Phase 4.2 bound `sv` but added no refresh path) | Client interceptor re-selects stored membership once and retries; membership id persisted at selection sites |
| BUG-21 error leakage | **Confirmed** — 5xx returned raw `err.message` in all envs; 422s echoed `err.value` (passwords/tokens) | Generic 5xx client message (details server-logged in all envs), CastError value dropped, validation `value` omitted entirely |
| BUG-22 stale staff console | **Confirmed** — polls waiting list only; `activeEntry` set only by local actions | `fetchQueueData` (poll + socket) reconciles `activeEntry` via track API using a pure, tested helper |
| BUG-23 phone identity | **Confirmed** — raw trimmed phone as identity; format variants evade one-ticket rule | Normalized phone identity (`+`/separators stripped) + 7–15 digit validation |
| BUG-24 deleted-service crash | **Confirmed** — `entry.serviceId._id` deref in track (and recall) after populate-null | Null-safe service resolution; track degrades to position-unknown, recall returns clean 409 |

---

## 2. Root causes and fixes (by batch)

### Batch A — queue integrity (`server/src/services/queue.service.js`, `queue.controller.js`, `constants/index.js`)
- **BUG-10:** capacity was check-then-incremented after entry creation; daily queue was find-then-create; the token-sequence upsert raced on first use. Fix: atomic conditional `$inc` capacity claim (`totalIssuedToday < capacity`) *before* sequence allocation, compensated (`$inc -1`) if entry creation fails (including unique-index conflicts); queue creation retries on duplicate-key and re-reads the winner; sequence upsert retries on duplicate-key. Sequence gaps remain possible if creation fails after sequence allocation — unchanged, documented.
- **BUG-11:** `findOneAndUpdate({_id, status: previous})` makes the transition itself atomic (loser gets a clean 409), counters move only after commit via `$inc` (with the existing waiting-count recount kept as reconciliation), serving cursors (`Counter.currentServingEntryId`, `Queue.currentTokenNumber`) are cleared on terminal transitions out of CALLED/IN_SERVICE, and `activeTokenGroup` is released only on COMPLETED/CANCELLED so SKIPPED/NO_SHOW → WAITING re-queues keep DB-level one-ticket uniqueness. The dead divergent `VALID_QUEUE_TRANSITIONS` constant was removed (service machine is sole source of truth).
- **BUG-13:** `callNext` now refuses (409) while the counter serves a CALLED/IN_SERVICE ticket unless `force: true` is sent (previous ticket → SKIPPED, counter detached); counter status is no longer forced to ACTIVE (PAUSED/OFFLINE preserved); metrics write and counter/queue updates are conditional atomic operations keyed to the serving pointer read at claim time.
- **BUG-14:** `joinQueue` now mirrors appointment-path eligibility: service ACTIVE, branch exists and is ACTIVE (missing branch → 404), organization exists (missing → 404; SUSPENDED/ARCHIVED/INACTIVE → 409), `settings.allowWalkIns === false` → 409. ONBOARDING/PENDING_OWNER_ACTIVATION orgs remain joinable (public discovery intentionally includes them).
- **BUG-23:** guest identity uses `normalizePhone` (separators stripped, leading `+` dropped) for the group, the active-ticket query, and the stored `customerPhone`; malformed numbers (not 7–15 digits) are rejected with 400. A bare national number remains intentionally distinct from its country-coded form (no reliable inference).
- **BUG-24:** track/recall resolve the service id null-safely (`serviceId?._id || serviceId`); orphaned tickets return position-unknown tracking (200) and a clean 409 on recall instead of TypeError 500s.

### Batch B — references & deletion (`hierarchy.service.js`, `platform.service.js`)
- **BUG-16 (counters):** `createCounter` now verifies branch ∈ org (404), department ∈ org (404) and department.branchId = branchId (400), and every `supportedServiceIds` entry ∈ org **and** in the selected branch (400). Combined with the Phase 4.1 callNext org filter, crafted counters can no longer claim foreign tickets.
- **BUG-16 (deletion):** `deleteOrganization` cascades to invitations, memberships, assignments, departments, services, counters, queues, entries, appointments, slot reservations (by org service ids), and branches — inside one `withTransaction` together with the audit entry (audit now last, same transaction, `recordAudit` session-aware). User accounts are preserved with `organizationId`/`assignedBranchId` nulled (multi-org users keep other memberships); the audit trail itself is retained.

### Batch C — authorization (`staff.routes.js`, `analytics.routes.js`, `permissions.js`, `appointment.service.js`, queue platform handling)
- **BUG-17:** both route files now run `membershipGuard` before legacy `authorize` (which already honors `membershipAuthorized`), so membership-only owners/managers pass on permission + scope. Controllers already resolved org membership-first.
- **BUG-18 (decision: platform CAN operate desks):** `PLATFORM_PERMISSIONS` gained the `QUEUE_*` operational set + `APPOINTMENT_VIEW`/`APPOINTMENT_OPERATIONAL_ACTION`; queue services accept `isPlatformAdmin` and resolve tenant from the loaded resource (counter lookup, status/recall by id, waiting-list scoped to explicitly named services, own-history by staff id); appointment `isInStaffScope` returns true for platform scope. The membership-required desk *list* endpoint still requires an org membership (platform has no tenant context to list against) — documented behavior.

### Batch D — invitations & workspace (invitation.service, `client.js`, workspace pages)
- **BUG-19:** invitations-manager scope now defaults to `SELECTED_BRANCHES` at creation and at legacy acceptance (never silently ORG_WIDE); branch/selected managers list only invitations overlapping their branches (the `$size:0` org-wide leak removed); UI form default aligned to least privilege (explicit Org-wide choice remains available to authorized granters).
- **BUG-20:** `client/src/api/client.js` response interceptor recognizes workspace-expiry 403s (pure, tested predicate in `utils/workspaceRefresh.js`), re-selects the workspace via `POST /api/me/workspace` using the membership id persisted at selection sites (Org/Branch workspace pages), stores the fresh token, and retries the original request exactly once. Failure clears the stale context. Single-membership fallback (server) and mount-time re-selection (pages) are unchanged.

### Batch E — leakage & client journeys (middleware, customer pages, StaffConsolePage)
- **BUG-21:** 5xx responses are masked to a generic message in every environment (full detail logged server-side); CastError no longer echoes the bad identifier; validation errors carry only `field` + `message` (submitted passwords/tokens can no longer appear in bodies/logs via this path).
- **BUG-15:** LiveTicketPage and MyQueuePage pass the stored `queueless_tracktoken_<entryId>` capability token to `cancelTicket` (server already enforced JWT-or-capability).
- **BUG-22:** staff console refresh (5s poll + `queue:*:ticket_updated`/`token_called` socket callbacks → `fetchQueueData`) now also re-tracks the active entry and reconciles it via a pure helper (`utils/staffConsoleState.js`, unit-tested): terminal/gone tickets clear the console instead of leaving a stale CALLED/IN_SERVICE display with a running timer.

---

## 3. Files modified

**Server:** `src/services/queue.service.js`, `src/controllers/queue.controller.js`, `src/services/hierarchy.service.js`, `src/services/platform.service.js`, `src/routes/staff.routes.js`, `src/routes/analytics.routes.js`, `src/policies/permissions.js`, `src/services/appointment.service.js`, `src/services/invitation.service.js`, `src/middleware/error.middleware.js`, `src/middleware/validate.middleware.js`, `src/constants/index.js` (dead constant removal).

**Client:** `src/api/client.js`, `src/utils/workspaceRefresh.js` (new), `src/utils/staffConsoleState.js` (new), `src/pages/customer/LiveTicketPage.jsx`, `src/pages/customer/MyQueuePage.jsx`, `src/pages/staff/StaffConsolePage.jsx`, `src/pages/orgworkspace/TeamSection.jsx` (default scope), `src/pages/orgworkspace/OrgWorkspacePage.jsx`, `src/pages/branchmanager/BranchManagerWorkspacePage.jsx` (persist membership id), `src/components/layout/OrganizationSidebar.jsx`, `src/components/layout/OrganizationProfileMenu.jsx`, `src/context/AuthContext.jsx`, `src/api/orgWorkspace.api.js` (clear membership id alongside token).

**Tests (new):** `server/tests/queueIntegrity.test.js` (10), `server/tests/mediumSecurityBatchBCDE.test.js` (11), `client/tests/staffConsoleState.test.js` (4), `client/tests/workspaceRefresh.test.js` (3), `client/tests/guestCancelToken.test.js` (2).

**API/behavior changes to note:** `callNext` gains optional `{ force }` and returns 409 when the counter is busy serving; skipping/no-showing a ticket no longer frees the customer's one-active-ticket slot (must re-wait, complete, or cancel); validation error objects no longer contain `value`; 5xx messages are generic; manager invitations default to SELECTED_BRANCHES; Super Admins can now operate queue desks and confirm/check-in/no-show appointments.

---

## 4. Tests added (evidence per finding)

- **queueIntegrity.test.js (10):** capacity overshoot proof under 8-way concurrency (exactly 3×201, `totalIssuedToday=3`); concurrent first-joins create one daily queue with unique tokens; same-guest concurrency yields one ticket; BUG-14 gates (inactive service/suspended org/inactive branch/walk-ins-off → 409, missing branch → 404); BUG-23 format-variant collisions + invalid phone 400; BUG-11 concurrent COMPLETED applies once (`totalServedToday=1`), cursor clearing on skip, SKIPPED keeps group → re-wait → cancel releases → rejoin allowed; BUG-13 busy 409 → force skips previous, PAUSED preserved; BUG-24 orphan track 200 / recall 409 after service deletion.
- **mediumSecurityBatchBCDE.test.js (11):** counter foreign branch/department/service + branch-mismatched department rejected (valid creation still 201); org deletion cascade across 13 collections with user preserved/nulled + audit retained + sibling tenant untouched; BUG-17 membership-only staff list + analytics 200, membership-less customer still 403; BUG-18 platform waiting/call-next/recall/status + appointment confirm 200; BUG-19 default scope persisted as SELECTED_BRANCHES (no-branch manager invite 400), org-wide invite hidden from branch/selected viewers but visible to owner; BUG-21 register 422 contains neither the submitted password nor any `value` key, unit-level 500 masking (no host/secret leakage), CastError generic message.
- **Client (9):** `reconcileActiveEntry` terminal/gone/fresh cases; workspace-refresh predicate positives/negatives; static guards that both customer pages pass the track token to `cancelTicket`.

---

## 5. Exact test execution results

| Check | Result |
|---|---|
| Full backend suite (`npm test`) | **417 tests, 417 pass, 0 fail, 0 skipped** (435.7 s) |
| New queueIntegrity | **10/10 pass** |
| New mediumSecurityBatchBCDE | **11/11 pass** |
| Related: queueEngine+appointment+hierarchy+platform | 36/36 pass |
| Related: invitation+membershipAuth+criticalQueueAuthz (LEGACY+ENFORCED) | 84/84 pass |
| Related: socket_e2e+security+orgWorkspace+analytics_qr+staffConsoleAccess (×2) | 51/51 pass |
| Client unit tests (6 files incl. 3 new) | **38/38 pass** |
| Client lint | exit 0, **40 warnings** (pre-existing baseline restored after fixing 2 new catch-param warnings) |
| Client production build | **success** |
| Syntax checks | all modified server files pass `node --check` |

Baseline was 396 backend tests; Phase 4.4 adds **21** (417 total). Client tests 29 → 38.

**Execution honesty note:** during development the combined BCDE file twice stalled in this environment because its in-memory `mongod` died mid-run (verified: test subprocess CPU frozen, no mongod process, unrelated daemon untouched). The stalls were diagnosed by process inspection, only those specific trees were terminated, and root causes in the *test fixtures* were found and fixed (`fx.b` never assigned; validator-required fields missing from negative payloads; two ACTIVE OWNERs violating the partial unique index; missing `customerId` on fixture appointments; a platform-scope bug in the new callNext guard — `branches: null` treated as empty scope — which the new BUG-18 test correctly caught and was fixed in production code). No production code was changed to accommodate broken fixtures beyond that genuine platform-scope fix. Playwright e2e was not run (full-stack harness not exercised this phase); guest-cancel and staff-console journeys are covered by backend capability tests (pre-existing), new client guards/helpers, lint, and build.

---

## 6. Remaining risks / deployment implications

1. **Busy-counter 409 is a behavior change:** staff workflows that double-call "Call Next" now get an explicit error until the current ticket is completed/skipped (or `force` is sent — the current UI does not send it). Train staff / monitor for the new 409 message after deploy.
2. **SKIPPED/NO_SHOW tickets retain the one-active-ticket slot** until re-waited then completed/cancelled: customers who were skipped can no longer simply rejoin as a new ticket; staff must re-wait them (existing transition) — this is the invariant the audit intended, but support teams should expect the change.
3. **Platform desk powers** are now real: any SUPER_ADMIN credential can call-next/transition/recall appintments across tenants. Ensure platform accounts are tightly held; audit logging for queue transitions is unchanged (no per-transition audit entries exist today).
4. **Org deletion is now fully destructive across tenant data** (previously partial): it runs transactionally with standalone-compensation fallback; there is still no soft-delete/undo. User accounts survive with nulled refs and lose access to the deleted tenant's data immediately.
5. **Error-contract changes:** clients must not depend on validation `value` echoes (none in-repo did) or on specific 5xx messages (now generic; correlation via server logs).
6. **Manager invitations without explicit scope** now land as SELECTED_BRANCHES and require branches; legacy scopeless manager invitations will fail acceptance with a reissue message instead of minting org-wide managers.
7. **Phone storage normalized** (digits, no `+`/separators) for new joins; historical rows keep raw formats (identity checks are date-scoped to today, so transition impact is same-day only).
8. Not a git repository — no commit/diff artifact; recommend version control before staging deploy.

---

## 7. Findings not fully closed / out of scope

- **BUG-12:** closed in Phase 4.1; re-verified here via criticalQueueAuthz suites (84/84 combined run).
- Everything in **Low (L-01…L-18)** remains open, including analytics 08:00–19:00 bucket window (L-01, partially mitigated by Phase 4.3 zoned hours), notification pagination (L-02), presence `service:` room cleanup (L-03), ticket-room branch scope (L-04), staff deactivation completeness (L-08), hierarchy legacy-org resolution (L-09), and deployment ambiguities (L-18).
- Desk appointment **list** endpoint remains membership-required for platform admins (no tenant context); direct desk actions work.
- Token-sequence gaps on failed entry creation remain possible by design (see §2, BUG-10).
