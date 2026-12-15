# CI Regression Resume Checkpoint

## Workspace and run

- Workspace: `C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess`
- Branch: `ci/diagnostics`
- Current HEAD: `06ba0296adc3831d36f5039125426f07f82ed1af`
- Run inspected: [49450203401](https://github.com/Abhiho11a/Queueless/actions/runs/49450203401)
- Tested commit: `04f7443e615c94aeed632582098c11d0934bbc72`
- Workflow result: failed; job `152221481428`
- Artifact: `ci-diagnostics-evidence` (downloaded locally; see evidence path below)
- Remediation run: [49457122056](https://github.com/Abhiho11a/Queueless/actions/runs/49457122056), in progress for commit `06ba0296adc3831d36f5039125426f07f82ed1af`.

## Planning-policy record

```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "none",
  "reason_codes": ["multiple-files", "shared-module", "workflow-evidence"]
}
```

## Recovered results

- Full backend: 461 tests, 450 passed, 11 failed, 0 skipped/cancelled/todo; 193064.9 ms; process exit 1.
- Per-file diagnostic batches: 44 files; 38 passed, 6 failed, 0 timed out.
- Batch failures: `counterOrgIndependence.test.js`, `directCounterModel.test.js`, `mediumSecurityBatchBCDE.test.js`, `migration.test.js`, `queueIntegrity.test.js`, and `reconcileAppointments.test.js`.
- Browser matrix: 93 tests; 38 passed, 55 failed, 0 skipped; 11 minutes. Chromium: 27/31 passed; Firefox: 6/31; WebKit: 5/31.
- All 9 accessibility cases failed because the axe builder used `.tags()` instead of `.withTags()`. This was corrected in HEAD `fa8493f`, but has not yet been rerun.
- E2E smoke on Chromium passed before the full matrix.

## Backend failure matrix and classification

| Failure | Evidence and likely category | Current status |
|---|---|---|
| Six counter independence tests failed in `test.before`; expected counter creation 201, got 500. MongoDB explicitly rejected retryable writes on the standalone test endpoint; stack at `hierarchy.service.js:215`. | Test infrastructure / standalone URI configuration. | Confirmed root cause; not yet corrected. |
| `directCounterModel.test.js`: call-next expected 200, got 403 because its staff membership fixture lacked the counter assignment. | Invalid authorization fixture. | Corrected in HEAD `fa8493f`; pending verification. |
| `mediumSecurityBatchBCDE.test.js`: organization deletion expected 200, got 500; standalone MongoDB rejected retryable writes inside deletion. | Test infrastructure / standalone URI configuration. | Confirmed root cause; not yet corrected. |
| `migration.test.js`: missing-URI test expected a nonzero exit, got 0. `environment.js` supplies a localhost default in test mode and the CLI consumes that fallback. | Genuine migration CLI safety defect. | Confirmed; require an explicitly configured URI. |
| `queueIntegrity.test.js`: concurrent completion produced one success and one 400; test expected 200 and 409. Service intentionally returns 400 for an invalid transition from `COMPLETED` to `COMPLETED`; exactly one mutation succeeded. | Incorrect test expectation; preserve the existing HTTP contract and assert one mutation. | Confirmed; update the expectation and verify counter totals. |
| `reconcileAppointments.test.js`: `uri is not defined` in the empty-database test; fixture has `testUri`. | Test fixture typo. | Corrected in HEAD `fa8493f`; pending verification. |

## Browser failure matrix

- Accessibility: the three page checks failed on each of Chromium, Firefox, and WebKit due to the unsupported axe `.tags()` call. Corrected in HEAD `fa8493f`; pending verification.
- Chromium: 4 failures total. The counter-creation E2E case received a generic 500; its server response was consistent with the standalone retryable-write error above.
- Firefox: 25 failures; WebKit: 26 failures. Most were locator or browser-diagnostics failures during appointment, queue, auth, and workspace flows. The captured logs include browser-cancelled GETs and WebSocket startup/close diagnostics; latest fixture code in HEAD reclassifies known Firefox/WebKit cancelled GETs. Remaining cases must be reevaluated after fixing the standalone URI and running the focused cross-browser cases.
- Do not infer the remaining browser failures are product defects until fresh runs distinguish application responses from cross-browser cancellation diagnostics.

## Work already reused

- Database client lifecycle cleanup and safe database naming: commits `be66b76` and `8663de8`; smoke correction was independently demonstrated in run `49449779629`.
- The diagnostic run did not regress the lifecycle stages: Stage 4 probes, DB-helper regression, and standalone/replica transaction checks passed.
- No Counter Connect worktree was modified.

## Current source state

- Base HEAD was `fa8493fa933e4dbaeeeadb0625337736b398355e`; targeted remediation is committed as `06ba0296adc3831d36f5039125426f07f82ed1af` and pushed to `origin/ci/diagnostics`.
- `.github/workflows/queueless-ci-diagnostics.yml`: standalone test URI now disables retryable writes.
- `server/scripts/migrateMemberships.js`: migration refuses to use the implicit localhost fallback when both `--db` and explicit `MONGODB_URI` are absent; CLI usage documents the explicit URI requirement.
- `server/tests/queueIntegrity.test.js`: the expected second completion response now follows the current invalid-transition contract (400), while retaining the exactly-once served counter assertion.
- The run tested ancestor `04f7443`; later changes in `fa8493f` correct the two test fixtures above, browser cancellation classification, and axe API usage.

## Verification since recovery

- Focused migration guard: `node --test --test-name-pattern='missing required DB configuration is refused' tests\migration.test.js` — 1 passed, 0 failed, exit 0.
- `git diff --check` passed.
- `node --check server\scripts\migrateMemberships.js` passed.
- Database-backed queue and standalone retry-write cases have not yet been rerun; local Windows MongoMemoryServer startup is a known `spawn UNKNOWN` blocker. Use Linux CI.
- In run `49457122056`, setup, replica/standalone startup, lifecycle probes, DB-helper regression, transaction checks, backend smoke, password hashing, analytics/QR, hierarchy/membership, and invitation stages passed. Backend batch 1 failed, batch 2 passed, and batch 3 is in progress; failed-job logs are not available from the GitHub log endpoint until the overall job completes. Later stages remain pending.

## Evidence

- Downloaded artifact directory: `%TEMP%\queueless-ci-evidence-49450203401-20261215-085815\extracted`
- Backend report: `tmp\ql_diag_backend.log`
- Per-file reports: `tmp\ql_diag_b1.json` through `tmp\ql_diag_b6.json`
- Browser report: `tmp\ql_diag_browsers.log`
- Playwright error contexts and media: `home\runner\work\Queueless\Queueless\client\test-results\`
- Artifact includes test-only diagnostic output; do not copy raw output into public documentation.

## Next actions

1. Read run `49457122056` and its jobs/logs; verify standalone counter creation/deletion, migration URI refusal, and queue concurrency in Linux CI.
2. If targeted backend cases pass, evaluate full backend and browser results from that same run, then remediate any remaining failures before another full matrix.
3. Reevaluate browser failures after the standalone URI correction and the already-applied `fa8493f` fixture fixes.

Exact local state check:

```powershell
git -C 'C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess' status --short
git -C 'C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess' rev-parse HEAD
```
