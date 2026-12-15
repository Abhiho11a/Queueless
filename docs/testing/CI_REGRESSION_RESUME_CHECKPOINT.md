# CI Regression Resume Checkpoint

## Workspace and latest run

- Diagnostic workspace: `C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess`
- Branch: `ci/diagnostics`
- Local remediation commits pushed and verified:
  - `58e99a3db7391e721c55cd275237cff05802f499` Fix CI transaction and E2E fixtures
  - `5d6cb0dc1984e483a4ea112eb33c312996e10799` Update CI regression checkpoint
- Remote `origin/ci/diagnostics` verified at `5d6cb0dc1984e483a4ea112eb33c312996e10799` (matches local HEAD).
- Push result: fast-forward `015a89d..5d6cb0d`, exit code 0.
- Latest workflow triggered by push: [49464515281](https://github.com/Abhiho11a/Queueless/actions/runs/49464515281) (in_progress, commit `5d6cb0d`).
- Latest completed run: [49457122056](https://github.com/Abhiho11a/Queueless/actions/runs/49457122056) tested `06ba0296adc3831d36f5039125426f07f82ed1af`; failed.
- Evidence downloaded to `%TEMP%\queueless-ci-evidence-49457122056-20261215-040520\extracted`.
- The prior run `49450203401` tested `04f7443e615c94aeed632582098c11d0934bbc72`; its results are retained below as historical evidence only.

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

## Completed run 49457122056

- Full backend: 461 tests, 453 passed, 8 failed, 0 skipped, 0 cancelled, 0 TODO; 167805.9 ms; process exit code 1.
- Per-file diagnostic batches: 44 files; 41 passed, 3 failed, 0 timed out.
- Failed files: `counterOrgIndependence.test.js`, `mediumSecurityBatchBCDE.test.js`, and `queueIntegrity.test.js`.
- Browser matrix: 93 tests, 52 passed, 41 failed, 0 skipped; approximately 9.3 minutes.
- Chromium: 29/31 passed; Firefox: 14/31; WebKit: 9/31.
- Accessibility: 6/9 passed; the remaining three were landing-page checks using a `main` selector that does not exist on that route.
- Lifecycle, transaction startup, migration, fixture, E2E server startup/shutdown, and Chromium smoke stages passed. No final regression verdict is justified.

## Deduplicated backend failure matrix

| Failure | Evidence and classification | Remediation status |
|---|---|---|
| Six counter independence tests fail in a shared `before` hook: handler creation returns 500 at `hierarchy.service.js:215`, inside a transaction. The standalone server supports CRUD but rejects the transaction/retryable-write operation. | Mongoose 9 / standalone transaction fallback compatibility. Same root cause as organization deletion. | Fallback matcher and focused unit test are committed locally; verify against the exact CI error fields. |
| Organization deletion in `mediumSecurityBatchBCDE.test.js` returns 500 at `platform.service.js:591` during the same unsupported standalone transaction operation. | Mongoose 9 / standalone transaction fallback compatibility. | Covered by the shared fallback change; database-backed test pending. |
| Concurrent queue completion returned 409 in this run while the then-current test expected 400; the request race can also return 400 when it observes the already-completed ticket. Exactly one completion should succeed and increment served count. | Timing-dependent valid rejection paths; retain the exactly-once invariant. | Test now permits either 400 or 409 while requiring one 200 and one served increment; pending CI verification. |
| `directCounterModel.test.js` and `reconcileAppointments.test.js` no longer fail. The explicit-URI migration guard passes. | Previously corrected fixture/CLI issues. | Confirmed passing in run `49457122056`; do not redo absent a related source change. |

## Browser failure analysis

- The counter-creation E2E case received a 500 consistent with the unsupported transaction issue.
- Playwright E2E can inherit `TEST_MONGODB_STANDALONE_URI` from the workflow. The test DB helper prioritizes that variable over `TEST_MONGODB_URI`, so E2E could use standalone despite its explicit replica-set URI. Current local edits clear the standalone variable for E2E; confirm selected topology in the next CI logs.
- Three axe checks failed on the landing page because the route does not render `main`. The local accessibility test now scans `body`; this change is unverified.
- Firefox and WebKit diagnostic failures included Socket.IO polling POSTs reported as `NS_BINDING_ABORTED` / `Load request cancelled`. The local fixture now treats only known browser cancellation errors on Socket.IO polling POSTs as aborted requests; unverified.
- Appointment tests used identical names/dates across three browser projects against a shared E2E database. Repeated records caused strict locator failures. Local edits give each project unique booking dates/names and scope actions to the matching card; unverified.
- Queue-join failures in Firefox/WebKit showed an active token owned by another seeded customer. All nine customer fixtures shared `+15550000`; the queue correctly treats matching phone numbers as the same active-token identity, so cleanup as the current customer could not cancel the other customer's ticket. The E2E seed now assigns unique phone numbers.
- `functional.e2e.spec.js` selected the first join link on the service list. The artifact showed it navigated to a dynamically created service with no counters instead of `General Service`. The helper now scopes the join link to the General Service card.
- A Firefox dynamic-import page error referencing `SidebarNavGroup.jsx` remains unclassified. Reassess it from the next run rather than speculating or weakening assertions.

## Source state and changes

Previously pushed:

- `06ba0296adc3831d36f5039125426f07f82ed1af`: disables retryable writes for the standalone test URI, makes migration require an explicit DB URI, and initially updates the queue concurrency expectation.
- `015a89d`: checkpoint-only update after that run.

Committed locally in `58e99a3db7391e721c55cd275237cff05802f499` and awaiting push:

- `server/src/utils/transaction.js` and `server/tests/transaction.test.js`: recognize the observed standalone retryable-writes failure as an unsupported-transaction signature; add fallback/session-cleanup coverage.
- `server/tests/queueIntegrity.test.js`: allow either valid 400/409 losing-race response while preserving exactly-once assertions.
- `.github/workflows/queueless-ci-diagnostics.yml` and `client/e2e/playwright.config.js`: clear the standalone test URI for E2E so the replica-set URI is selected.
- `client/e2e/specs/accessibility.e2e.spec.js`: use `body` for landing-page axe checks.
- `client/e2e/fixtures.js`: classify known Socket.IO polling POST cancellation errors.
- `client/e2e/specs/appointment-management.e2e.spec.js`: use project-specific booking data and scoped appointment cards to avoid cross-project record collisions.
- `server/scripts/e2e-server.cjs`: give each seeded customer a distinct phone number, consistent with the duplicate-active-token rule.
- `client/e2e/specs/functional.e2e.spec.js`: target the named General Service instead of the first service link.

No Counter Connect workspace or feature branch has been modified. Do not merge, deploy, or change production credentials.

## Verification since latest source edits

- Focused transaction unit tests: 5 passed, 0 failed, 0 skipped; these cover the fallback matcher, session cleanup, and non-transactional retry path.
- `node --check` passed for all nine changed JavaScript files after the E2E seed/selector corrections.
- `npm run test:e2e -- --list`: 93 tests in 7 files; Playwright configuration and test collection succeeded without starting the database.
- A full `node --test tests/transaction.test.js` attempt on Windows failed at MongoMemoryServer startup with the known `spawn UNKNOWN` restriction. No database-backed result was produced; use Linux CI.
- The database-backed tests, new browser behavior, and E2E topology selection are not verified locally; Windows MongoMemoryServer startup is known to fail with `spawn UNKNOWN`. Use Linux CI.
- Previously corrected migration missing-URI test passed locally (1/1) and in run `49457122056`.
- Previously corrected direct-counter and appointment-reconciliation fixtures passed in run `49457122056`.

## Evidence paths

- Run `49457122056` artifact: `%TEMP%\queueless-ci-evidence-49457122056-20261215-040520\extracted`
- Backend report: `tmp\ql_diag_backend.log`
- Per-file reports: `tmp\ql_diag_b1.json` through `tmp\ql_diag_b6.json`
- Browser report: `tmp\ql_diag_browsers.log`
- Playwright error contexts and media: `home\runner\work\Queueless\Queueless\client\test-results\`
- Older run artifact: `%TEMP%\queueless-ci-evidence-49450203401-20261215-085815\extracted`
- Evidence contains test-only diagnostic output; do not copy raw output into public documentation.

## Exact next actions

1. Monitor workflow run [49464515281](https://github.com/Abhiho11a/Queueless/actions/runs/49464515281) (in_progress, commit `5d6cb0d`).
2. Once complete, confirm standalone transaction fallback behavior, E2E replica-set selection, backend counts, and per-browser/accessibility results against commit `5d6cb0d`.
3. If targeted failures remain, use their exact CI evidence for focused fixes and rerun related cases before another full matrix. Do not claim completion until every mandatory gate passes on one final reviewed commit.
4. Update this checkpoint after every meaningful milestone (workspace, branch, local/remote SHA, latest run, passing tests, remaining failures, evidence dir, pending execution, exact next command/action).

Local state commands:

```powershell
git -C 'C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess' status --short
git -C 'C:\Users\abhis\.codex\worktrees\ql-lifecycle\QueueLess' rev-parse HEAD
```
