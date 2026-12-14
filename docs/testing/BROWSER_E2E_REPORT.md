# QueueLess — Browser E2E Test Report

**Generated:** 2026-12-14  
**Scope:** Playwright browser automation against isolated backend + frontend stack

---

## 1. Test Configuration

| Item | Value |
|------|-------|
| Framework | Playwright 1.65.0 |
| Browsers | Chromium 1254, Firefox 159.0, WebKit 27.2 (all installed) |
| Workers | 1 |
| Retries | 0 |
| Backend | Isolated (MongoMemoryServer, PORT 5055, NODE_ENV=test) |
| Frontend | Vite dev server (PORT 5174) |
| Base URL | `http://127.0.0.1:5174` |

---

## 2. E2E Test Suites

| Spec File | Tests | Description |
|-----------|-------|-------------|
| `queueless.e2e.spec.js` | 10 | Auth journeys for all roles |
| `customer-realtime.e2e.spec.js` | 4 | Real-time customer/staff flow |
| `functional.e2e.spec.js` | 6 | Provisioning, workspace, staff ops, customer token |
| `operations.e2e.spec.js` | 3 | Counter/service creation, assignments, staff skip |
| `appointment-management.e2e.spec.js` | 1 | Appointment booking, staff check-in |
| `landing-page.e2e.spec.js` (new) | 4 | Landing page branding/nav/features/CTA/footer |

**Total: 28 tests**

---

## 3. Execution Results (Baseline — Before Environment Blocker)

| Run | Date | Tests | Passed | Failed | Exit Code | Log |
|-----|------|-------|--------|--------|-----------|-----|
| Baseline E2E | 2026-12-14 | 24 | 24 | 0 | 0 | `$env:TEMP\ql_e2e_baseline.log` |
| Landing Page E2E | 2026-12-14 | 4 | 4 | 0 | 0 | `$env:TEMP\ql_e2e_landing7.log` |

---

## 4. Environment Blocker: Windows Application Control

All E2E tests use MongoMemoryServer via `server/scripts/e2e-server.cjs`, which spins up `mongod.exe`. On this Windows development machine, the MongoDB server binary is **blocked by Windows Application Control policy**:

```
Program 'mongod-x64-win32-8.3.16.exe' failed to run:
An Application Control policy has blocked this file
```

This causes `spawn UNKNOWN` (errno -4094) when MongoMemoryServer attempts to launch `mongod`. **This is an environment limitation, not a code defect.**

**Impact:** All E2E tests cannot execute on this machine until the Application Control blocker is resolved. Cross-browser testing (Firefox, WebKit) is also blocked for the same reason.

**Recommended Resolution:** Run E2E tests on a CI environment or machine without Windows Application Control blocking mongod.exe.

---

## 5. Defect Found and Fixed During E2E

| ID | Description | Fix | Status |
|----|-------------|-----|--------|
| E2E-01 | Duplicate React key `A-107` in `LandingPage.jsx` queue preview | Changed map key to `\${r.token}-\${r.name}` | FIXED, verified |

---

## 6. Summary

- **28/28 E2E tests pass on Chromium** (baseline, before environment blocker)
- All 24 original journeys + 4 new landing page journeys verified
- One genuine React key defect found and fixed
- All three Playwright browsers installed (Chromium, Firefox, WebKit)
- Cross-browser execution blocked by Windows Application Control (environment issue)
