# QueueLess — Browser E2E Test Report

**Generated:** 2026-12-14  
**Scope:** Playwright browser automation against isolated backend + frontend stack

---

## 1. Test Configuration

| Item | Value |
|------|-------|
| Framework | Playwright 1.65.0 |
| Browser | Chromium (only engine installed) |
| Workers | 1 |
| Retries | 0 |
| Backend | Isolated (MongoMemoryServer, PORT 5055, NODE_ENV=test) |
| Frontend | Vite dev server (PORT 5174) |
| Base URL | `http://127.0.0.1:5174` |
| Isolated stack | Never reaches production Netlify/Render |

---

## 2. E2E Test Suites

| Spec File | Tests | Description |
|-----------|-------|-------------|
| `queueless.e2e.spec.js` | 10 | Auth journeys for all roles (super admin, owner, manager, staff, customer, unauthenticated) |
| `customer-realtime.e2e.spec.js` | 4 | Real-time customer/staff flow, private ticket room isolation |
| `functional.e2e.spec.js` | 6 | Super Admin provisioning, owner/manager workspace, branch scope, staff call-next/start/complete, customer token/cancel |
| `operations.e2e.spec.js` | 3 | Counter/service creation, assignment deactivate/reactivate, staff skip, foreign ticket denial |
| `appointment-management.e2e.spec.js` | 1 | Appointment booking, staff check-in, cross-customer denial |
| `landing-page.e2e.spec.js` (new) | 4 | Landing page branding/nav/hero/features/CTA/footer, directory, login/register links, mobile nav |

**Total: 28 tests**

---

## 3. Execution Results

| Run | Date | Tests | Passed | Failed | Exit Code | Log |
|-----|------|-------|--------|--------|-----------|-----|
| Baseline E2E | 2026-12-14 | 24 | 24 | 0 | 0 | `$env:TEMP\ql_e2e_baseline.log` |
| Landing Page E2E | 2026-12-14 | 4 | 4 | 0 | 0 | `$env:TEMP\ql_e2e_landing7.log` |

---

## 4. Defect Found and Fixed During E2E

| ID | Description | Fix | Status |
|----|-------------|-----|--------|
| E2E-01 | Duplicate React key `A-107` in `LandingPage.jsx` queue preview (when tick=3, `next='A-107'` collides with "You" token `'A-107'`) | Changed key to `${r.token}-${r.name}` | FIXED, verified |

---

## 5. Test Coverage by Role

| Role | Journeys Covered |
|------|------------------|
| Super Admin | Login, platform workspace, view orgs |
| Organization Owner | Login, workspace, org overview, create branch |
| ORG_WIDE Manager | Login, selected workspace, denied from super-admin |
| SELECTED_BRANCHES Manager | Login, selected workspace, denied from super-admin |
| Branch Manager | Login, assigned branch workspace |
| Staff | Login, staff console, call next/start/complete |
| Customer | Login, directory, org, service, token, track queue |
| Unauthenticated | Redirected to login for protected routes |

---

## 6. Real-Time Verification

- `customer-realtime.e2e.spec.js` passed: customers receive live queue events from staff; private ticket rooms reject other customers.
- Socket.IO "DENIED join" messages in server logs are expected — they represent rejected unauthorized room subscriptions (tenant/ticket isolation working correctly).

---

## 7. Summary

- **28/28 E2E tests pass** across Chromium.
- All 24 original journeys + 4 new landing page journeys.
- One genuine React key defect found and fixed.
- Firefox/WebKit not available (cross-browser blocked).
- No production URLs/credentials referenced — isolated stack only.
