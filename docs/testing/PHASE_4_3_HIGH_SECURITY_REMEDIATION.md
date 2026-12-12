# Phase 4.3 — High-Priority Security Remediation (BUG-07, BUG-08, BUG-09)

- **Date:** 2026-12-05
- **Scope:** BUG-07 (staff created via product/seed can never enter the staff console), BUG-08 (UTC-only operational dates, no branch timezone), BUG-09 (public directory regex injection + unbounded pagination)
- **Status:** Implemented and verified. Full backend suite: **396 pass / 0 fail**.
- **Baselines preserved:** Phase 4.1 (BUG-01/12/02) and Phase 4.2 (BUG-03/04/05/06) protections and tests are untouched and still pass. No production/staging database was accessed; no migration or deployment script was run. No tests were deleted or weakened (one new test expectation was corrected during development to match the prescribed `parsePagination` semantics; see §6 note).

---

## 1. Original vulnerabilities (exact audit findings)

### BUG-07 — Staff created through the product/seed can never enter the staff console
Audit evidence: `POST /api/staff` (`staff.controller.js:35-61`) and `seedData.js:71-86` created legacy `User` records with **no OrganizationMembership/BranchAssignment**. The client then (a) resolves legacy STAFF to the CUSTOMER workspace (`workspaceResolver.core.js:41-44,109-117`), landing on `/directory`, and (b) hard-requires an ACTIVE STAFF membership for `/staff/dashboard` (`ProtectedRoute.jsx:82-91`, `App.jsx:94-104`). Backend LEGACY queue routes would accept these users, but the UI never lets them in.

### BUG-08 — All dates/times are UTC; no branch timezone exists
Audit evidence: queue "today" was `new Date().toISOString().split('T')[0]` (`queue.service.js:28`, mirrored in presence/estimation/analytics/hierarchy/customer services and the client); appointments interpreted date+HH:mm as UTC (`appointment.service.js:53,376-390`); the Branch model had no timezone field. For a UTC+5:30 branch the queue day rolled over at 05:30 local and a 10:00 appointment was enforced as 10:00 UTC = 15:30 local.

### BUG-09 — Public organization directory: unescaped regex search + unbounded pagination
Audit evidence: `organization.service.js:59-79` — unauthenticated route with no validator; `search` interpolated directly into `$regex` (line 63), `limit` was `Number(limit)` with no cap (line 76), and `page` flowed into `skip` unchecked. Crafted patterns forced expensive unanchored scans (ReDoS class); `limit=1000000` loaded the whole directory per request.

---

## 2. Root causes

| Bug | Root cause (verified in current code) |
|---|---|
| BUG-07 | Staff provisioning wrote only the legacy `User` row. The membership model (authoritative for workspace resolution and, since Phase 4.1, fail-closed for queue operations) was never populated, so resolver + route gate both denied entry. |
| BUG-08 | No branch timezone existed anywhere, so every operational-date derivation defaulted to UTC and appointment wall-times were converted as if UTC. |
| BUG-09 | User input was used as a regex pattern verbatim, pagination was passed through unclamped, and the public route had no query-shape validation (object-valued params could reach the query layer). |

---

## 3. Design (safest minimal remediation)

- **BUG-07 — backend-only model completion** (audit option A): make staff creation produce the membership state the rest of the system already requires, transactionally. No client routing changes: the existing resolver/gate work unchanged once a real ACTIVE STAFF membership + ACTIVE branch assignment exist. Branch is mandatory (scopeless memberships fail closed since Phase 4.1): supplied branch must belong to the org; otherwise the org's first ACTIVE branch is used, and an org with no active branch is rejected.
- **BUG-08 — additive timezone, no data-format migration:** add `Branch.timezone` (IANA, default `UTC` → legacy behavior preserved for existing branches), centralize derivation in one utility, and thread branch context through the services that already know the branch (queue, estimation, presence, hierarchy, organization profiles, analytics, customer stats, appointments, desk list). Stored `YYYY-MM-DD` strings keep their format; only their derivation becomes branch-local. Org-wide listings that can span zones match the *set* of branch-local todays. Client pickers use `Intl` with the branch zone when populated, browser-local otherwise; the server remains authoritative.
- **BUG-09 — escape + clamp + shape validation**, mirroring `platform.service.js` (`parsePagination`, escaped searches): literal-only search, `page ≥ 1`, `1 ≤ limit ≤ 100` (default 12), route validator rejecting non-string/object-valued params with 422.

---

## 4. Files modified

### Server — BUG-09
1. `server/src/services/organization.service.js` — `escapeRegExp`, `parseDirectoryPagination` (clamped), non-string search/industry ignored; exports both helpers.
2. `server/src/validators/organization.validator.js` — new `listOrganizationsValidator` (string-typed `search`/`industry`/`page`/`limit`, search ≤100 chars).
3. `server/src/routes/organization.routes.js` — validator + `validate` on public `GET /`.

### Server — BUG-07
4. `server/src/controllers/staff.controller.js` (rewritten) — org resolved membership-first; branch validated/defaulted; user + ACTIVE STAFF membership (`branchIds`) + ACTIVE branch assignment created in one `withTransaction`; duplicate-key mapped to 409.
5. `server/src/services/auth.service.js` — `createUserByAdmin` accepts an optional transaction session (backward compatible).
6. `server/seedData.js` — idempotently ensures the demo staff operator has ACTIVE membership + assignment (heals pre-existing seeds).

### Server — BUG-08
7. `server/src/utils/operationalTime.js` (**new**) — `isValidTimeZone`, `normalizeTimeZone`, `getOperationalDateStr`, `getZonedHour`, `zonedTimeToUtcMs` (two-pass DST-safe conversion), `getBranchTimeZone`.
8. `server/src/models/Branch.js` — `timezone` field, default `UTC`, IANA-validated.
9. `server/src/validators/organization.validator.js` — optional `timezone` on branch create/update (422 on invalid zone).
10. `server/src/services/queue.service.js` — branch-local operational day for `joinQueue`, `getOrCreateDailyQueue`, `callNext`; `listWaitingEntries` matches the org's branch-local today set.
11. `server/src/services/estimation.service.js` — rolling-average window uses the service branch's operational date.
12. `server/src/services/presence.service.js` — `getActiveWaitingCount` uses the service branch's operational date.
13. `server/src/services/hierarchy.service.js` — `listServices` populates branch `timezone` and matches each branch's operational date.
14. `server/src/services/organization.service.js` — slug/member profiles compute per-branch operational dates; `updateBranch` accepts `timezone` (`createBranch` already spreads validated data).
15. `server/src/services/analytics.service.js` — default reporting date is branch-local (branch-scoped) or the branch-today set (org-wide); hourly buckets use the reporting branch's zoned hour.
16. `server/src/services/customer.service.js` (rewritten filtering) — upcoming counts/list filter per appointment/ticket branch operational date in JS (cached branch timezones); response shapes unchanged.
17. `server/src/services/appointment.service.js` — slot availability (`minimumStartTime`), bookable-date bounds, check-in window, cancellation cutoff, and no-show timing all interpret wall times in the branch timezone; `getAvailableSlots` accepts a null date (branch operational today); customer appointment populates include branch `timezone`.
18. `server/src/controllers/appointment.controller.js` — desk list default date resolves branch-locally (single branch) or as the scoped branch-today set.

### Client — BUG-08
19. `client/src/utils/operationalDate.js` (**new**) — `getOperationalDateStr(timeZone)` via `Intl` (browser-local fallback), `addDaysToDateStr`.
20. `client/src/pages/customer/BookAppointmentPage.jsx` — min/max/default derived from the branch operational date; "UTC" labels corrected to branch-local.
21. `client/src/pages/customer/CustomerAppointmentsPage.jsx` — upcoming/past classification uses each appointment's branch timezone.
22. `client/src/pages/staff/StaffConsolePage.jsx` — desk appointments no longer send a UTC date; the server resolves the branch-local day.

### Tests
23. `server/tests/organizationDirectoryHardening.test.js` (new, 8)
24. `server/tests/staffConsoleAccess.test.js` (new, 6)
25. `server/tests/staffConsoleAccess.enforced.test.js` (new, 1)
26. `server/tests/operationalTime.test.js` (new, 4)
27. `server/tests/branchTimezone.test.js` (new, 4)
28. `client/tests/operationalDate.test.js` (new, 3)

---

## 5. Tests added (what each proves)

### BUG-09 — `organizationDirectoryHardening.test.js` (8)
- Unit: escaping (`A.B` → `A\\.B`, `(a+)+$` literal) and pagination clamping.
- `search=A.B` returns only `A.B Graphics`, not decoy `AXB Studio` (regex semantics neutralized).
- Crafted ReDoS pattern `(a+)+$` is treated literally → 200, empty result.
- `limit=1000000` → clamped to 100; `page=-3&limit=abc` → page 1 / limit 12.
- `?search[$ne]=x` (object-valued) → 422.
- Legitimate flows: substring search, industry filter, page-2 pagination, suspended orgs hidden, onboarding orgs discoverable.

### BUG-07 — `staffConsoleAccess.test.js` (6, LEGACY) + `.enforced.test.js` (1, ENFORCED)
- POST /api/staff creates user + ACTIVE STAFF membership (`branchIds`) + ACTIVE assignment.
- Full journey: created staff logs in, `/api/me/memberships` shows ACTIVE STAFF (the exact resolver input for `/staff/dashboard`), then queue join → call-next → IN_SERVICE succeeds.
- ENFORCED: owner-created staff logs in and calls next under authoritative membership scope.
- No-branch request defaults to the org's ACTIVE branch; cross-org branch → 400 with no user created; org with no active branch → 400; duplicate email → 409.

### BUG-08 — `operationalTime.test.js` (4) + `branchTimezone.test.js` (4) + client `operationalDate.test.js` (3)
- Unit: Kolkata/NY/UTC operational dates at fixed instants; DST-aware slot conversion (EDT vs EST); invalid-zone rejection/normalization; client helper equivalents.
- Integration with mocked `Date`: at `2026-01-01T20:00Z` a Kolkata branch issues `KOL-1/KOL-2` dated `2026-01-02` and staff call-next finds them; at the next Kolkata midnight the sequence resets to `KOL-1` dated `2026-01-03`. A UTC branch at the same instant still dates `2026-01-01` (legacy behavior preserved).
- Appointments: at 09:50 Kolkata the 09:30 slot is unavailable and 10:00 is available (branch-local interpretation); booking + customer check-in inside the 15-minute early window succeeds where the old UTC interpretation rejected it as hours early; the created queue entry carries the branch-local date.
- Branch create/update validation: invalid zone → 422; valid zone persisted.

---

## 6. Exact test execution results

| Check | Command | Result |
|---|---|---|
| Full backend suite (final) | `cd server; npm test` | **396 tests, 396 pass, 0 fail, 0 skipped** (1191 s) |
| New BUG-09 suite | `tests/organizationDirectoryHardening.test.js` | **8/8 pass** |
| New BUG-07 suites | `tests/staffConsoleAccess.test.js` + `.enforced.test.js` | **7/7 pass** |
| New BUG-08 suites | `tests/operationalTime.test.js` + `tests/branchTimezone.test.js` | **8/8 pass** |
| Directory/branches/analytics/hierarchy/presence | `tests/organization.test.js tests/analytics_qr.test.js tests/hierarchy.test.js tests/presence.test.js` | **22/22 pass** |
| Seed/queue (regression) | `tests/seedHardening.test.js tests/queueEngine.test.js` | **8/8 pass** |
| Appointments/membership/workspace/lifecycle | `tests/appointment.test.js tests/membershipAuth.test.js tests/orgWorkspace.test.js tests/orgLifecycle.test.js` | **57/57 pass** |
| Client tests | `node --test tests/operationalDate.test.js tests/workspaceResolver.test.js tests/noHardcodedDemoCredentials.test.js` | **29/29 pass** |
| Client lint | `cd client; npm run lint` | **exit 0, 0 errors, 40 warnings** (pre-existing baseline; one new warning introduced during development was fixed) |
| Client build | `cd client; npm run build` | **success** |
| Syntax checks | `node --check` on all modified server files | **all pass** |

Baseline was 373 backend tests; Phase 4.3 adds **23** (396 total).

**Execution honesty note:** the first full-suite attempt backgrounded after the foreground timeout and the machine suspended mid-run (8.6 h wall clock); exactly one test failed — `transaction.test.js` replica-set `mongod` failed to start within 10 s (infrastructure, unrelated to these changes). That file re-ran standalone at **13/13 pass**, no stale processes were present, and the full suite was then re-run in the foreground to the **396/396** result above. One new unit-test expectation (`limit: 0`) was corrected during development to match the prescribed `parsePagination` semantics (`|| default` fallback); no existing test was changed.

---

## 7. Remaining risks

1. **Existing branches default to UTC.** No backfill was run (per safety rules): non-UTC deployments must set `Branch.timezone` per branch (now possible via branch create/update APIs/UI payloads). Until set, behavior is byte-identical to before. Stored date strings need no format migration; historical rows remain bucketed by their original UTC derivation.
2. **Org-wide aggregations near midnight** (analytics default date, desk list, waiting list) cover the *set* of branch-local todays; the analytics response `date` field is a single representative operational date. Counts are correct; the label is approximate only when branches span a date boundary simultaneously.
3. **Pre-fix staff accounts** in existing databases still lack memberships (the seed heals the demo account on re-run; product-created staff from before this change must be recreated or invited). No backfill/migration was executed, per instructions.
4. **BUG-07 adjacency not changed:** `deleteStaff` deactivation completeness (audit L-08) and the staff-route guard ordering (audit BUG-17) are out of Phase 4.3 scope and unchanged.
5. **DST-gap wall times** (e.g. 02:30 on spring-forward day) resolve via the two-pass offset iteration to the first valid instant; slots are generated from opening hours, so impact is limited to manually specified edge times.
6. **Playwright e2e was not run** in this phase (requires the full dev stack); the admin-created-staff journey is covered end-to-end at the API + resolver-input level in both LEGACY and ENFORCED modes.
7. **Not a git repository** — recommend initializing version control before further remediation.

---

## 8. Findings not yet fixed

Phase 4.3 covers only BUG-07, BUG-08, BUG-09. Still open from the original audit:

- **Medium:** BUG-10–BUG-24 (queue-join races, non-atomic transitions, `callNext` abandoning served tickets, joins allowed for inactive/suspended services, guest cancel token omission in the client, counter cross-tenant references, org-deletion orphans, guard ordering for membership-only roles (BUG-17), super-admin queue access (BUG-18), invitation scope leaks/defaults (BUG-19), 15-minute workspace expiry UX (BUG-20), error/validation leakage (BUG-21), stale staff console state (BUG-22), guest phone normalization (BUG-23), deleted-service crash (BUG-24)).
- **Low:** L-01–L-18 (analytics 08:00–19:00 window distortion, notification pagination, presence accuracy, audit ordering, mailer injection, deactivation completeness, health endpoint, bootstrap output, dead code, lint debt, broken doc links, deployment ambiguities).

Do not start the next phase until this baseline is deployed and verified in staging.
