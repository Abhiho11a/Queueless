# QueueLess — Cross-Browser Test Report

**Generated:** 2026-12-14  
**Scope:** Browser engine coverage for Playwright E2E tests

---

## 1. Available Browser Engines

| Engine | Available | Version | Notes |
|--------|-----------|---------|-------|
| Chromium | Yes | 1254 (via Playwright 1.65.0) | Primary test engine |
| Firefox | No | Not installed | Not available locally |
| WebKit | No | Not installed | Not available locally |

Only Chromium is installed via `.local/share/ms-playwright/chromium-1254`. Firefox and WebKit binaries are not present.

---

## 2. Cross-Browser Execution

| Suite | Engine | Tests | Passed | Failed | Status |
|-------|--------|-------|--------|--------|--------|
| Full E2E (24 tests) | Chromium | 24 | 24 | 0 | PASS |
| Landing Page E2E (4 tests) | Chromium | 4 | 4 | 0 | PASS |
| Full E2E (24 tests) | Firefox | — | — | — | BLOCKED (engine not installed) |
| Full E2E (24 tests) | WebKit | — | — | — | BLOCKED (engine not installed) |

---

## 3. Recommendation

Install Firefox and WebKit Playwright browsers (`npx playwright install firefox webkit`) and run a critical-path regression suite (auth, queue join, staff operations) on each engine before production release.
