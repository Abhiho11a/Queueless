# CI Workflow Comparison Report

**Generated:** 2026-12-14  
**Compared workflows:**
- `.github/workflows/queueless-ci.yml` (full CI) — failing Run #8: https://github.com/Abhiho11a/Queueless/actions/runs/49268935800 (45d0ac1)
- `.github/workflows/queueless-ci-diagnostics.yml` (focused diagnostics) — passing Run #6: https://github.com/Abhiho11a/Queueless/actions/runs/49268196554 (580f6a8)

## Purpose

Identify configuration differences that explain why diagnostics passed while full CI failed. This is a read-only comparison; no workflow "fix" was applied to mask failures.

## High-impact differences

| Area | Full CI | Diagnostics | Impact |
|---|---|---|---|
| Backend test scope | `npm test` = full suite (`node --test --test-concurrency=1 ./tests/*.test.js`) | Staged: DB smoke, deploymentValidation, userPasswordHashing, analytics_qr, then (new) per-file batched runner | **Critical**. Diagnostics previously covered only a tiny subset; full suite exposes failures/hangs. |
| Backend evidence on failure | No per-file logs; artifact path `/tmp/ql_backend_*.log` never written; job cancelled on 30m timeout | Per-file/batched runner prints start/end/status/duration/tail; logs uploaded | **Critical** for diagnosis. Full CI lacks actionable timeout evidence. |
| E2E scope | Full Playwright suite, all specs, 3 browsers (chromium/firefox/webkit) | Single smoke spec (`landing-page.e2e.spec.js`, chromium only) | **Critical**. Smoke pass does not validate full suite. |
| Accessibility scope | `accessibility.e2e.spec.js` full run as separate job | Not run | **Critical**. |
| Browser jobs | Matrix (3 jobs) + separate a11y job | One job, stage 8 only | Different coverage. |
| E2E/a11y startup log capture | No independent backend/frontend startup logs; only Playwright report/test-results artifacts | Stage 7 captures `/tmp/ql_e2e_server.log` + `/tmp/ql_health.json`; Stage 8 captures Playwright output | **Medium**. Full CI cannot distinguish webServer startup failure from test failure without logs/artifacts. |
| Job dependencies | a11y needs `[frontend]`; ci-status needs all | single job | Low. |
| Timeouts | backend 30m; e2e 45m; a11y 20m | diagnostics job 45m | Comparable. |

## Same / low-risk areas

| Area | Both |
|---|---|
| Node version | 22.x |
| OS | ubuntu-latest |
| MongoDB | Docker `mongo:7 --replSet rs0 --bind_ip_all`, same readiness loop |
| TEST_DB_MODE/URI | URI mode, isolated DB name (`queueless_test`/`queueless_e2e`/`queueless_diag`), RS URI (no directConnection) |
| Auth env | `JWT_SECRET` test value, `MEMBERSHIP_AUTH_MODE=ENFORCED`, `INVITATION_PREVIEW_ENABLED=false`, `NODE_ENV=test` |
| Playwright config | same `client/e2e/playwright.config.js` (webServer starts e2e-server.cjs + Vite dev; ports 5055/5174; reuseExistingServer false) |
| e2e server script | same `server/scripts/e2e-server.cjs` |
| Dependency install | `npm ci` |

## Evidence from Run #8 (full CI)

- Backend: setup succeeded; step 6 cancelled at 30m; no per-test output artifact.
- E2E chromium/firefox/webkit: setup succeeded (mongo, npm ci, playwright install all green); step 9 (Run Playwright...) failed fast (59/83/70s job totals).
- Accessibility: setup succeeded; step 9 failed fast (64s).
- Failure logs/artifacts not downloadable in this environment (403/no auth).

## Evidence from Diagnostics #6

- All stages passed including DB smoke, password regression, analytics_qr, backend startup probe, chromium landing-page smoke.

## Conclusions

1. **Backend:** Full CI timeout is a real full-suite problem not covered by previous focused diagnostics. Diagnostics workflow lacked full-suite coverage until per-file runner was added.
2. **Browser/A11y:** Full CI fails in the Playwright execution step after successful setup. Smoke test passing in diagnostics is insufficient evidence. Root cause unknown without logs; likely a failing spec in full suite or a webServer startup issue only visible in full run.
3. **Observability gap:** Full CI does not preserve per-file backend logs or independent webServer startup logs for Playwright jobs.

## Recommended CI improvements (after root cause fixed)

- Capture backend per-file output / test reporter artifact in full CI.
- Capture Playwright webServer stdout/stderr (backend/frontend) as artifacts on E2E/a11y jobs.
- Keep `if: always()` artifact uploads (already present) but include server logs.
- Do not weaken gates/timeouts.