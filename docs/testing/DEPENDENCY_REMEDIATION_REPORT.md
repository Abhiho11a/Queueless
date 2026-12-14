# QueueLess — Dependency Security Remediation Report

**Generated:** 2026-12-14  
**Branch:** `fix/mongoose-9-security-remediation`  
**Baseline commit:** `3ad4ca2`

---

## 1. Executive Summary

All critical production dependency vulnerabilities have been remediated. The MongoDB Node.js driver (`mongodb@6.20.0`) bundled by Mongoose 8.x was vulnerable to 3 advisories (1 critical, 1 high, 1 moderate). The only supported remediation path was a **Mongoose 9 major upgrade** (mongoose@9.13.4), which bundles mongodb@7.9.x and resolves all three advisories. Dev-only `mongodb-memory-server` vulnerabilities were also resolved by upgrading to @12.0.0.

**Result: 0 vulnerabilities across both production and full audits.**

---

## 2. Advisory Reconciliation

| Advisory ID | Title | Severity | Vulnerable Range | Fixed By |
|-------------|-------|----------|------------------|----------|
| GHSA-qmhq-mh7j-xr7c | MongoDB SRV validation can redirect database traffic | Critical | >=3.3.3 <7.8.0 | mongodb >=7.8.0 |
| GHSA-77w5-j825-v4qm | MongoDB driver timeout can expose other users' replies | High | >=6.11.0 <6.22.0 | mongodb >=6.22.0 |
| GHSA-c5cf-gf4q-92vj | MongoDB OIDC ENV confusion bypasses ALLOWED_HOSTS | Moderate | >=6.7.0 <7.9.0 | mongodb >=7.9.0 |

The installed `mongodb@6.20.0` (via mongoose@8.24.13) fell within all three vulnerable ranges.

---

## 3. Why Mongoose 9 Was the Only Option

- **mongoose@8.24.13 is the final mongoose@8.x release** — it declares `mongodb: ~6.20.0`, which resolves to mongodb@6.20.x
- No mongoose@8.x patch release bundles mongodb@7.x
- The CRITICAL SRV advisory requires **mongodb >=7.8.0**, which mongoose@8.x cannot use
- A Mongoose 9 major upgrade was **required**, not optional

---

## 4. Changes Applied

### `server/package.json`

| Dependency | Before | After | Type |
|------------|--------|-------|------|
| `mongoose` | `^8.9.5` | `^9.13.4` | Production |
| `mongodb-memory-server` | `^10.1.3` | `^12.0.0` | Dev-only |

### `server/package-lock.json`
Regenerated via `npm install`.

### Dependency Tree After Remediation

```
queueless-server@1.0.0
+-- mongodb-memory-server@12.0.0 (dev)
|   `-- mongodb-memory-server-core@12.0.0
|       `-- mongodb@7.10.0 (dev, NOT vulnerable)
`-- mongoose@9.13.4
    `-- mongodb@7.9.1 (prod, NOT vulnerable)
```

---

## 5. Audit Results

| Audit Scope | Before | After | Status |
|-------------|--------|-------|--------|
| Production | 2 critical | **0 critical** | ✅ RESOLVED |
| Full (incl. dev) | 4 critical | **0 critical** | ✅ RESOLVED |

---

## 6. Node.js Compatibility

| Requirement | Actual | Status |
|-------------|--------|--------|
| mongoose@9 engines: node >=20.19.0 | Node v24.19.0 | ✅ Compatible |
| Render production runtime | Node 22.12.0 | ✅ Compatible (>=20.19.0) |

---

## 7. Backups

- `server/package.json.bak.mongoose8` — Original package.json
- `server/package-lock.json.bak.mongoose8` — Original lockfile
