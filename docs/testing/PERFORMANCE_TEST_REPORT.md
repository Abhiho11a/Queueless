# QueueLess — Performance Test Report

**Generated:** 2026-12-14  
**Scope:** Performance testing strategy and results

---

## 1. Test Approach

No dedicated load-testing framework (k6, Artillery) is currently installed in the repository. Performance verification was limited to:

- Production build timing (`vite build` ≈ 1.5s)
- Backend test suite duration (~218s for 448 tests)
- E2E suite duration (~1.8m for 24 journeys)

No staged load tests (1/10/25/50/100 concurrent users) were executed because:
- No load-testing tool is installed
- Load tests require an isolated, authorized test environment
- Local load testing against the production-like stack was not performed

---

## 2. Performance Observations

| Metric | Value | Source |
|--------|-------|--------|
| Client production build time | ~1.5s | `npm run build` |
| Backend test suite duration | ~218s | `npm test` (448 tests) |
| E2E suite duration | ~1.8m | 24 Playwright journeys |
| Client main chunk | 564.57 kB (158.75 kB gzip) | Vite build output (>500 kB warning) |

---

## 3. Recommendations

1. Install k6 or Artillery for bounded load tests against an isolated test backend.
2. Address the main chunk size warning (>500 kB) via code splitting if needed.
3. Run P95/P99 latency measurements against the isolated backend:
   - Target: P95 read API < 500ms
   - Target: P95 write API < 1s
   - Target: Error rate < 1%
   - Target: Zero queue integrity violations under concurrency

---

## 4. Status

**NOT RUN** — no load-testing framework installed; performance targets documented but not measured.
