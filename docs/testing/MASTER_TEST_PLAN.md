# QueueLess — Master Test Plan

**Audit date:** 2026-12-13  
**Baseline commit:** `3ad4ca2`  
**Status:** In execution

---

## 1. Test Strategy Overview

This is a comprehensive QA audit of QueueLess covering all 29 phases defined in the audit mandate. Testing is evidence-based: no results are claimed without actual execution.

### Test Levels
1. **Backend unit/integration** — Node `--test` runner, `server/tests/**/*.test.js`
2. **API integration** — Supertest-style HTTP tests via existing backend suite
3. **Frontend component/lint** — `oxlint`, production build
4. **Browser E2E** — Playwright with isolated backend (MongoMemoryServer) + Vite dev server
5. **Socket.IO reliability** — Existing `socket_e2e.test.js` + high-security socket tests
6. **Security** — Existing `security.test.js`, `highSecurity*.test.js`, dependency audit
7. **Deployment** — `validateDeploymentConfig.js`, env validation
8. **Responsive/Visual** — Screenshot-based at multiple breakpoints
9. **Accessibility** — Automated scans (existing qa-*.cjs tools)
10. **Cross-browser** — Playwright Chromium (primary); Firefox/WebKit if available
11. **Performance** — Bounded load tests against isolated environment

### Test Data
- Synthetic accounts only (seeded via `server/scripts/e2e-server.cjs` for E2E, via test fixtures for backend unit tests)
- No production data, no production database
- MongoMemoryServer for isolated backend tests; real Atlas only for deployment validation (read-only connectivity check)

---

## 2. Phase Execution Order

| Phase | Area | Command | Baseline Status |
|-------|------|---------|-----------------|
| 0 | Reconnaissance | — | Complete (PROJECT_TEST_INVENTORY.md) |
| 1-2 | Planning & Environment | — | In progress |
| 3 | Baseline | `npm test` (server), `npm run lint` (client), `npm run build` (client), `npm audit` | Being executed |
| 4 | Backend unit | `npm test` (server) | In progress |
| 5 | REST API | Covered by backend suite | Pending |
| 6 | Database integrity | Covered by backend suite | Pending |
| 7 | Frontend components | `npm run lint`, `npm run build` | Pending |
| 8 | Browser E2E | `npm run test:e2e` (client) | Pending |
| 9 | Public website | Browser navigation | Pending |
| 10-18 | Role-based E2E | Covered by Playwright specs | Pending |
| 19 | Responsive | Screenshots | Pending |
| 20 | Accessibility | Existing qa-*.cjs scans | Pending |
| 21 | Cross-browser | Playwright | Pending |
| 22 | Performance | Load tests (isolated env) | Pending |
| 23 | Deployment | `validateDeploymentConfig.js` | Pending |
| 24-28 | Defect mgmt, fixes, regression, CI | — | Pending |
| 29 | Reports | All docs/testing/*.md | Pending |

---

## 3. Entry/Exit Criteria

### Entry
- All dependencies installed (`node_modules` present)
- `.env.example` files present (no real `.env` tracked)
- Isolated test database available (MongoMemoryServer or localhost)

### Exit (per phase)
- All critical (P0/S1) tests PASS or are documented as blocked
- No new regressions vs. baseline
- Evidence artifacts saved for every executed test

### Final Release Verdict
- **PRODUCTION READY**: All local + hosted verification passed
- **READY FOR STAGING**: Critical local functionality verified; hosted verification outstanding
- **NOT READY**: Critical defects unresolved

---

## 4. Evidence Storage

- Backend logs: `$env:TEMP\ql_*.log`
- E2E artifacts: `client/test-results/`, `client/playwright-report/`
- Screenshots: `client/qa-shots/`
- Coverage: generated per tool
