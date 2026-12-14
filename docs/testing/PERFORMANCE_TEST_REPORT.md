# QueueLess — Performance Test Report

**Generated:** 2026-12-14  
**Scope:** Bundle size optimization and production build performance

---

## 1. Bundle Optimization

### Before Optimization

| Chunk | Size | Gzip |
|-------|------|------|
| `index-BQMMLxs-.js` (main) | 564.57 kB | 158.75 kB |
| All other chunks | < 51 kB each | — |

**Warning:** Main chunk exceeded Vite's 500 kB warning threshold.

### After Optimization

| Chunk | Size | Gzip |
|-------|------|------|
| `index-DVaH0ZjV.js` (entry) | 194.29 kB | 38.52 kB |
| `vendor-D4AVcDtX.js` (vendor) | 377.73 kB | 122.03 kB |
| All page chunks | < 51 kB each | — |

**No warning:** Entry chunk is below 500 kB threshold.

### Changes Applied

1. **Removed unused `recharts` dependency** from `client/package.json` — `recharts@^3.10.1` was declared but never imported in any source file.

2. **Removed unused imports from `LandingPage.jsx`:**
   - `LineChart` and `MapPin` from `lucide-react` (flagged by oxlint as unused)
   - `useCounter` function and `trustOrgs`/`trustCounters` variables (unused)

3. **Added Vite build chunk splitting** in `client/vite.config.js`:
   - All `node_modules` code is bundled into a separate `vendor` chunk
   - Application code stays in the entry chunk
   - Entry chunk reduced from 564.57 kB to 194.29 kB (66% reduction)

---

## 2. Production Build

| Metric | Value |
|--------|-------|
| Build command | `npm run build` (Vite) |
| Exit code | 0 |
| Build time | ~4.5s |
| Chunk size warning | None |

---

## 3. Load Testing

**NOT RUN** — no load-testing framework (k6/Artillery) installed. Load tests require an isolated, authorized test environment. Performance targets documented but not measured:

- P95 read API latency below 500 ms
- P95 ordinary write API latency below 1 second
- Unexpected server error rate below 1%
- Zero queue integrity violations under concurrency
