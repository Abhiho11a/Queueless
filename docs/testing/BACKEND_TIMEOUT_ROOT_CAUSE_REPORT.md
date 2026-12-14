# Backend Timeout / Regression Root-Cause Report

**Generated:** 2026-12-14  
**Migration branch:** `fix/mongoose-9-security-remediation`  
**Failing full CI run (Run #8):** https://github.com/Abhiho11a/Queueless/actions/runs/49268935800 (commit `45d0ac1`, backend cancelled at 30m)  
**Diagnostic run (per-file, batched):** https://github.com/Abhiho11a/Queueless/actions/runs/49292266992 (ci/diagnostics commit `7d7969c`, in progress at last check)

## Confirmed symptom (Run #8)

- Job: `Backend Regression` — **cancelled** after **1815s (30 minutes)**.
- Step 6 `Run backend test suite` (`npm test` = `node --test --test-concurrency=1 ./tests/*.test.js`) was cancelled by timeout.
- Setup steps succeeded (Mongo replica set started, Node 22.x, npm ci).
- No per-file test result/timing was emitted by the full CI workflow.
- Artifact `backend-test-log` uploads `/tmp/ql_backend_*.log` but workflow never wrote that file (no evidence captured).

## What is ruled out (evidence-backed)

- **Not the analytics_qr 403 fixture defect:** fixed on 45d0ac1; `analytics_qr.test.js` passes in diagnostics (Stage 6b, Diagnostics #6 and #7).
- **Not the Mongoose 9 pre-save/pre-validate `next()` incompatibility:** fixed in `User`, `BranchAssignment`, `OrganizationMembership`; `userPasswordHashing.test.js` passes in diagnostics.
- **Not MongoDB startup/replica-set readiness:** Stage 1-4 diagnostics pass (RS primary elected; CRUD+transaction smoke passes).
- **Not dependency install / Node version:** setup passes.

## Diagnostic evidence (in progress)

### Diagnostics #7 (per-file runner, feecce7) — failed
- Run: https://github.com/Abhiho11a/Queueless/actions/runs/49288754064
- Stage 6c `Per-file backend regression (bounded, diagnose timeout)` **failed** after running `server/scripts/ci-test-per-file.cjs` (120s per-file timeout).
- Stages 1-6b all passed. Stage 7/8 skipped due to 6c failure.
- Logs/artifacts not downloadable without auth; exact failing file unknown from this environment.

### Diagnostics #8 (batched per-file, 7d7969c) — in progress
- Run: https://github.com/Abhiho11a/Queueless/actions/runs/49292266992
- Batches (each runs selected files sequentially with 120s per-file timeout, `if: always()` so later batches still run):
  - B1 auth/assignments/counters: `analytics_qr, appointment, assignments, auth, branchTimezone, configHardening, counterOrgIndependence, counterSelection` — **FAILURE observed** (step 12).
  - B2 queue-authz/db/deploy/hierarchy: `criticalQueueAuthz.enforced, criticalQueueAuthz.legacy, dbLifecycle, deployIndexes, deploymentValidation, directCounterModel, health, hierarchy` — **FAILURE observed** (step 13).
  - B3 security/membership/migration: `highSecurityQr, highSecuritySockets, invitation, mailer, mediumSecurityBatchBCDE, membership, membershipAuth, migration` — in progress at last check.
  - B4 org/onboarding/platform: `migrationSafety, onboardingSecurity, operationalTime, organization, organizationDirectoryHardening, orgLifecycle, orgWorkspace, platform` — pending.
  - B5 queue/rate/security/session: `presence, queueEngine, queueIntegrity, rateLimit, reconcileAppointments, security, seedHardening, sessionRevocation` — pending.
  - B6 socket/staff-console/transaction: `socket_e2e, staffConsoleAccess.enforced, staffConsoleAccess, transaction, userPasswordHashing` — pending.

**Interpretation (provisional):** failures in B1 and B2 indicate the problem is not isolated to a single late test file; there may be multiple failing files and/or an environment/lifecycle issue affecting multiple files. This is not yet a confirmed root cause.

## Hypotheses (NOT confirmed)

| # | Hypothesis | Why plausible | Status |
|---|---|---|---|
| H1 | One or more tests hang (open handle / timer / socket / DB connection) causing suite timeout | Full suite cancelled at 30m; per-file diagnostics added | Unconfirmed - need per-file outcomes |
| H2 | `server/tests/transaction.test.js` hardcodes `directConnection: true` on mongoose.connect | Known from code reading; may conflict with RS/URI mode | Unconfirmed - not reproduced |
| H3 | Mongoose 9 / mongodb-memory-server 12 behavior change causes test cleanup/connect issues across many files | Widespread failures across B1/B2 suggest systemic issue | Unconfirmed |
| H4 | db-helper/test isolation issue (dbName collision / dropDatabase / disconnect lifecycle) under URI mode | Affects many files | Unconfirmed |
| H5 | Assertion failures (not hangs) in multiple tests due to Mongoose 9 behavior | Would explain fast per-file failures in batches | Unconfirmed - needs logs |

## Required next evidence

- Batch step outcomes and `/tmp/ql_diag_b*.json` / log tails from Diagnostics #8 (requires GitHub auth to download artifact, or user-provided log excerpts).
- For each failing file: exact exception, stack, duration, whether timeout or assertion failure.
- If timeouts: identify open handle (server/socket/timer/mongoose connection/session).

## Fix policy

- No speculative fixes.
- No timeout increases to hide hangs.
- No skipped/weakened tests.
- Fix only confirmed root causes, then rerun affected file + relevant regression + full suite.

**Status:** ROOT CAUSE UNCONFIRMED. Diagnostics in progress.