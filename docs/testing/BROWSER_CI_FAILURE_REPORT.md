# Browser / Accessibility CI Failure Report

**Generated:** 2026-12-14  
**Branch under investigation:** `fix/mongoose-9-security-remediation` (failing full CI) / `ci/diagnostics` (comparison)  
**Failing full CI run:** https://github.com/Abhiho11a/Queueless/actions/runs/49268935800 (Run #8, commit `45d0ac1`, completed/failure)  
**Passing focused diagnostic run:** https://github.com/Abhiho11a/Queueless/actions/runs/49268196554 (Diagnostics #6, commit `580f6a8`, completed/success)

## Scope

Evidence-based comparison and failure isolation for:
- Browser E2E (chromium/firefox/webkit)
- Accessibility (axe-core)

No speculative fixes applied. No UI/API/security behavior changed.

## Confirmed failure evidence (Run #8)

Source: GitHub Actions jobs/steps API (step-level conclusions).

| Job | Result | Duration | Failed step | Setup steps |
|---|---|---:|---|---|
| Browser E2E (chromium) | failure | 59s | Step 9 `Run Playwright E2E suite (chromium)` | Steps 1-8 all success (checkout, mongo RS, node setup, apt deps, npm ci client/server, playwright install) |
| Browser E2E (firefox) | failure | 83s | Step 9 `Run Playwright E2E suite (firefox)` | Steps 1-8 all success |
| Browser E2E (webkit) | failure | 70s | Step 9 `Run Playwright E2E suite (webkit)` | Steps 1-8 all success |
| Accessibility (axe-core) | failure | 64s | Step 9 `Run axe-core accessibility tests` | Steps 1-8 all success |

**What this confirms:**
- MongoDB replica set startup succeeded in all affected jobs.
- Node/dependency installation succeeded.
- Playwright browser/system dependency installation succeeded.
- Failure occurred during Playwright test execution / webServer startup inside the Playwright step, not during environment bootstrap.

**What is NOT confirmed (log access blocked):**
- Exact exception/stack trace.
- Whether failure was webServer backend startup, frontend startup, browser launch, test discovery, or a specific test assertion.
- First failing spec name.
- Whether Playwright report/test-results artifacts contain useful traces (artifacts were uploaded but cannot be downloaded without GitHub auth in this environment).

## Comparison with passing diagnostics (Diagnostics #6)

Diagnostics #6 (same code lineage) passed:
- Stage 7: `node scripts/e2e-server.cjs` started, `/api/health` probe succeeded (manual backend startup probe).
- Stage 8: `npx playwright test -c e2e/playwright.config.js specs/landing-page.e2e.spec.js --project=chromium --reporter=line` passed.

This proves the isolated backend can start and a single chromium landing-page smoke passes under diagnostics config. It does **not** prove the full suite passes.

## Configuration differences (confirmed)

| Area | Full CI (Run #8, failing) | Diagnostics #6 (passing) | Risk |
|---|---|---|---|
| Test scope | Full Playwright suite (`npx playwright test -c e2e/playwright.config.js --project=${{ matrix.browser }}`) | Single spec: `specs/landing-page.e2e.spec.js --project=chromium` | **High** - full suite may contain failing/flaky spec not exercised by smoke |
| Browsers | chromium + firefox + webkit matrix; accessibility separate chromium job | chromium only (smoke) | High - cross-browser issues not covered by diagnostics |
| Accessibility | Runs `accessibility.e2e.spec.js --project=chromium` as separate job (after frontend job) | Not run in diagnostics #6 | High |
| Mongo URI | `mongodb://127.0.0.1:27017/queueless_e2e?replicaSet=rs0` (E2E/a11y) | `mongodb://127.0.0.1:27017/queueless_diag?replicaSet=rs0` | Low |
| JWT/MEMBERSHIP env | `JWT_SECRET` from workflow env, `MEMBERSHIP_AUTH_MODE=ENFORCED`, `INVITATION_PREVIEW_ENABLED=false` passed to step | Same values | Low |
| Playwright config | Same file: `client/e2e/playwright.config.js` | Same file | None |
| webServer backend command | Same: `node scripts/e2e-server.cjs` (cwd server), reuseExistingServer false, timeout 360s | Same (Playwright-managed in stage 8); manual probe in stage 7 | Low |
| webServer frontend command | Same: `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort` | Same | Low |
| Ports | backend 5055 / frontend 5174 (from config) | Same | None |
| TEST_DB_MODE/URI passthrough | Passed as step env; config forwards process.env.TEST_DB_MODE/URI to webServer | Passed as step env; config forwards | Low |
| Dependency install | `npm ci` client+server; Playwright `--with-deps` | `npm ci` server+client; Playwright chromium `--with-deps` | Low |
| Artifact capture | Playwright report + test-results uploaded (always). No backend/frontend startup logs captured separately. | Playwright report + test-results uploaded; also captured `/tmp/ql_e2e_server.log` and `/tmp/ql_health.json` (manual probe) | **Medium** - full CI lacks independent server/frontend startup logs on webServer failure |
| Browser system deps | apt-get installs libs + `playwright install --with-deps` | `playwright install chromium --with-deps` | Low |

## Most likely failure classes (unconfirmed)

1. **Specific E2E spec/assertion failure in full suite** (not landing page) — plausible given smoke passes.
2. **webServer startup timeout/failure under Playwright** for full suite runs — less likely because smoke passed with same webServer config.
3. **Accessibility-specific axe violation/test failure** — plausible (a11y job runs different spec).
4. **Test data/selector drift in a non-smoke spec** — plausible.

No root cause is confirmed without the Playwright step log or artifacts.

## Required evidence still missing

- Exact failed-step output for Run #8 step 9 (chromium/firefox/webkit/a11y). **User must provide** (GitHub logs/artifacts require auth; unauthenticated API returns 403).
- Playwright HTML report / traces / screenshots from Run #8 artifacts.
- Browser console errors / server startup logs from the failing run.

## Recommended next diagnostic (minimal, evidence-first)

1. On `ci/diagnostics`, run full chromium suite (same command as CI) after confirming backend/health; capture webServer logs separately.
2. If fails, bisect by spec file (run specs individually) to identify first failing spec.
3. Run accessibility spec alone with same config.
4. Only after failure is reproduced with logs: apply smallest fix.

**Status:** BLOCKED on log/artifact access for Run #8; no code fix applied.