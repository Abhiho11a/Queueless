# QueueLess — Responsive Visual Test Report

**Generated:** 2026-12-14  
**Scope:** Responsive layout verification across multiple breakpoints

---

## 1. Test Breakpoints

| Width × Height | Device Class | Status |
|----------------|--------------|--------|
| 1920 × 1080 | Desktop | NOT RUN |
| 1440 × 900 | Desktop | NOT RUN |
| 1280 × 800 | Laptop | NOT RUN |
| 1024 × 768 | Tablet | NOT RUN |
| 768 × 1024 | Tablet (portrait) | NOT RUN |
| 390 × 844 | Mobile (iPhone 12) | NOT RUN |
| 360 × 800 | Mobile (Pixel) | NOT RUN |

---

## 2. Routes to Verify

| Route | Role Required | Status |
|-------|--------------|--------|
| `/` (Landing) | Public | NOT RUN |
| `/directory` | Public | NOT RUN |
| `/org/:slug` | Public | NOT RUN |
| `/org/:slug/services` | Public | NOT RUN |
| `/join/:slug` | Public | NOT RUN |
| `/ticket/:entryId` | Public | NOT RUN |
| `/login` | Public | NOT RUN |
| `/register` | Public | NOT RUN |
| `/customer/dashboard` | CUSTOMER | NOT RUN |
| `/customer/my-queue` | CUSTOMER | NOT RUN |
| `/customer/history` | CUSTOMER | NOT RUN |
| `/customer/appointments` | CUSTOMER | NOT RUN |
| `/staff/dashboard` | STAFF | NOT RUN |
| `/workspace/*` | ORGANIZATION_ADMIN | NOT RUN |
| `/admin/*` | ORGANIZATION_ADMIN | NOT RUN |
| `/super-admin/dashboard` | SUPER_ADMIN | NOT RUN |
| `/branch-workspace` | BRANCH_MANAGER | NOT RUN |

---

## 3. Visual Checks

| Check | Status |
|-------|--------|
| No horizontal overflow | NOT RUN |
| No clipped text | NOT RUN |
| No overlapping components | NOT RUN |
| No broken navigation | NOT RUN |
| No unusable mobile menus | NOT RUN |
| No overflowing tables | NOT RUN |
| Modal positioning correct | NOT RUN |
| Form usability | NOT RUN |
| No missing assets | NOT RUN |
| No browser console errors | NOT RUN |
| No failed network requests | NOT RUN |
| No broken internal links | NOT RUN |

---

## 4. Status

**NOT RUN** — Responsive visual testing requires the Playwright E2E stack, which is blocked on this machine by Windows Application Control preventing mongod.exe from spawning via MongoMemoryServer.

The CI pipeline includes E2E tests across Chromium, Firefox, and WebKit on Ubuntu, which can be extended to include responsive breakpoint testing.

Screenshots should be captured at each breakpoint and inspected visually. Automated checks alone cannot confirm visual quality.
