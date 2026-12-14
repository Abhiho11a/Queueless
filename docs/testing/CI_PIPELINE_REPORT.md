# QueueLess — CI Pipeline Report

**Generated:** 2026-12-14  
**Workflow:** `.github/workflows/queueless-ci.yml`  
**Runner:** Ubuntu Linux (`ubuntu-latest`)  
**Node.js:** 22.x (aligned with Render production runtime)

---

## 1. Workflow Overview

The CI pipeline runs on push to `main` or `fix/mongoose-9-security-remediation`, pull requests to `main`, and manual dispatch. It uses `concurrency` grouping to cancel in-progress runs for the same ref.

---

## 2. CI Jobs

| Job | Name | Runner | Timeout | Dependencies | Required Gate |
|-----|------|--------|---------|-------------|---------------|
| backend | Backend Regression | ubuntu-latest | 30 min | — | Yes |
| frontend | Frontend Quality | ubuntu-latest | 20 min | — | Yes |
| dependency-security | Dependency Security | ubuntu-latest | 15 min | — | Yes |
| e2e | Browser E2E (3 browsers) | ubuntu-latest | 45 min each | — | Yes |
| accessibility | Accessibility (axe-core) | ubuntu-latest | 20 min | frontend | Yes |
| deployment | Deployment Configuration | ubuntu-latest | 15 min | — | Yes |
| ci-status | CI Status Gate | ubuntu-latest | 5 min | all above | Yes |

---

## 3. Job Details

### Job 1: Backend Regression
- Checks out repository
- Sets up Node.js 22.x with npm caching
- Runs `npm ci` in `server/`
- Executes `npm test` (complete backend suite, Node `--test` runner)
- Uploads test log as artifact

### Job 2: Frontend Quality
- Sets up Node.js 22.x with npm caching
- Runs `npm ci` in `client/`
- Runs `npm run lint` (oxlint)
- Runs `npm run test:unit` (Vitest + React Testing Library)
- Runs `npm run build` with test VITE_API_URL/VITE_SOCKET_URL
- Uploads coverage and build artifacts

### Job 3: Dependency Security
- Installs client and server dependencies
- Runs `npm audit --json` (client), `npm audit --omit=dev --json` (server), `npm audit --json` (server full)
- **Security gate:** Fails if server production audit reports critical vulnerabilities > 0
- Saves raw JSON audit reports as artifacts

### Job 4: Browser E2E
- Matrix strategy: Chromium, Firefox, WebKit
- Installs Playwright system dependencies (libnss3, libatk1.0-0, etc.)
- Installs dependencies in both client and server
- Installs Playwright browser for the matrix entry
- Runs `npx playwright test -c e2e/playwright.config.js --project=${browser}`
- Uploads Playwright HTML report, screenshots, traces, videos

### Job 5: Accessibility
- Depends on frontend job
- Installs Playwright Chromium
- Runs `accessibility.e2e.spec.js` (axe-core WCAG 2.2 AA scans)
- Uploads accessibility evidence

### Job 6: Deployment Configuration
- Synthetic test configuration (never production credentials)
- Runs `node scripts/validateDeploymentConfig.js` with NODE_ENV=production
- Validates environment, JWT, CORS, MongoDB URI format

### Job 7: CI Status Gate
- Aggregates results from all required jobs
- Reports pass/fail status for each job

---

## 4. Security

- No `continue-on-error` on required gates
- No `pull_request_target` (uses `pull_request` only)
- Production secrets not exposed to workflow
- Synthetic values used for deployment validation
- Artifacts retained for 7 days
- Least-privilege GitHub permissions (default `contents: read`)

---

## 5. Evidence Artifacts

| Artifact Name | Contents | Retention |
|--------------|----------|-----------|
| backend-test-log | Backend test output log | 7 days |
| frontend-quality | Coverage reports, build output | 7 days |
| dependency-audit-reports | Raw npm audit JSON files | 7 days |
| playwright-report-{browser} | HTML report, screenshots, traces, videos | 7 days |
| accessibility-evidence | axe-core scan results | 7 days |

---

## 6. Status

**Workflow created but not yet executed.** The branch must be pushed to GitHub to trigger the first CI run. Historical results (448/448 backend, 28/28 E2E, 95/95 security) are from pre-migration local runs on Node.js v24.19.0 and must not be presented as post-migration verification.
