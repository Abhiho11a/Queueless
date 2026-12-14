# QueueLess — Multi-User Real-Time Test Report

**Generated:** 2026-12-14  
**Scope:** Multi-browser concurrent real-time queue workflow verification

---

## 1. Test Scenario

Five independent browser contexts simultaneously:

| Browser Context | Role | Purpose |
|-----------------|------|---------|
| Browser A | Organization Admin | Create counters, assign staff |
| Browser B | Counter Staff | Call next, start/complete service |
| Browser C | Customer 1 | Book token, track queue |
| Browser D | Customer 2 | Book token, track queue |
| Browser E | Customer 3 | Book token, track queue |

---

## 2. Workflow Steps

| Step | Action | Expected Result | Status |
|------|--------|-----------------|--------|
| 1 | Admin creates two independent counters | Both counters visible in org page | NOT RUN |
| 2 | Admin assigns staff to Counter 1 | Staff can access Counter 1 only | NOT RUN |
| 3 | Staff logs in | Staff console shows assigned counter | NOT RUN |
| 4 | Customers 1-3 open Counter 1 page | All three see the counter page | NOT RUN |
| 5 | Verify live viewer count | Count shows 3 viewers | NOT RUN |
| 6 | Customers book tokens | Each gets a unique valid token | NOT RUN |
| 7 | Verify queue capacity and token uniqueness | No duplicate tokens, capacity not exceeded | NOT RUN |
| 8 | Staff receives new entries without refresh | Staff console updates automatically | NOT RUN |
| 9 | Verify customer queue positions | Each customer sees correct position | NOT RUN |
| 10 | Staff calls next token | Correct customer receives live "called" update | NOT RUN |
| 11 | Staff starts service | Customer sees "started" status | NOT RUN |
| 12 | Staff completes service | Customer sees "completed" status | NOT RUN |
| 13 | Verify remaining positions update | Positions shift automatically | NOT RUN |
| 14 | Verify wait estimates update | ETA recalculates after completion | NOT RUN |
| 15 | Verify org dashboard stats update | Stats reflect completed operations | NOT RUN |
| 16 | Repeat until queue empty | All tokens processed | NOT RUN |
| 17 | Verify Counter 2 remains independent | No cross-counter contamination | NOT RUN |

---

## 3. Network Interruption Testing

| Scenario | Expected Behavior | Status |
|----------|-------------------|--------|
| Browser offline → online | Socket.IO reconnects and resubscribes to rooms | NOT RUN |
| Temporary network interruption | No data loss, queue state consistent | NOT RUN |
| Browser refresh during operation | Session restored, queue state consistent | NOT RUN |

---

## 4. Security Verification

| Check | Expected Result | Status |
|-------|-----------------|--------|
| Unauthorized room subscription rejected | 403 / access denied | NOT RUN |
| Cross-organization access denied | Customer cannot see other org's queue | NOT RUN |
| Cross-counter access denied | Staff cannot operate unassigned counter | NOT RUN |

---

## 5. Latency Measurement

| Metric | Target | Actual | Status |
|--------|--------|--------|--------|
| Socket event → UI update latency | < 500ms | NOT MEASURED | NOT RUN |

---

## 6. Status

**NOT RUN** — Multi-user real-time testing requires the Playwright E2E stack with multiple concurrent browser contexts, which is blocked on this machine by Windows Application Control preventing mongod.exe from spawning via MongoMemoryServer.

The CI pipeline configures E2E tests across all three browsers on Ubuntu. This report template should be populated after CI execution.

**Historical note:** The `customer-realtime.e2e.spec.js` test (4 tests) passed pre-migration on Chromium, verifying:
- Customer receives live queue events from staff
- Private ticket rooms reject another customer
