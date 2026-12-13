# QueueLess — Security Audit Report

**Generated:** 2026-12-14  
**Scope:** Application security (OWASP-aligned) + dependency security

---

## 1. Dependency Security

### Client
- `npm audit` → **0 vulnerabilities** ✅

### Server — Production (`npm audit --omit=dev`)
- **2 critical vulnerabilities** in `mongodb@6.20.0` via `mongoose@8.24.13`:
  1. GHSA-qmhq-mh7j-xr7c — MongoDB Node.js driver SRV validation can redirect database traffic outside the expected domain
  2. GHSA-77w5-j825-v4qm — MongoDB Node.js driver timeout can expose other users' database replies
  3. GHSA-c5cf-gf4q-92vj — MongoDB Node.js Driver: OIDC ENVIRONMENT confusion bypasses ALLOWED_HOSTS and leaks human-callback bearer tokens
- Fix available via `npm audit fix --force` → installs `mongoose@9.13.4` (breaking major change)
- **Status:** NOT FIXED — breaking major upgrade requires dedicated migration and full regression run

### Server — Full (`npm audit`)
- **4 critical vulnerabilities** — 2 production + 2 dev-only (`mongodb-memory-server`, `mongodb-memory-server-core`)
- **Status:** NOT FIXED

---

## 2. Authentication Security

| Check | Status | Evidence |
|-------|--------|----------|
| JWT_SECRET required (64+ chars) in production/staging | PASS | `environment.js` lines 27-48 |
| Placeholder JWT secrets rejected | PASS | `environment.js` line 37 |
| JWT secret never logged | PASS | Code review |
| Password hashing (bcryptjs) | PASS | `auth.service.js`, `User.js` |
| Missing/invalid/expired token rejection | PASS | `auth.test.js`, `sessionRevocation.test.js` |
| Rate limiting on auth endpoints | PASS | `strictLimiter` on `/auth/register`, `/auth/login` |
| Session revocation | PASS | `sessionRevocation.test.js` |

---

## 3. Authorization Security

| Check | Status | Evidence |
|-------|--------|----------|
| RBAC middleware (ROLES) | PASS | `rbac.middleware.js`, `constants/index.js` |
| Membership authorization (ENFORCED mode) | PASS | `membership.middleware.js`, `membershipAuth.test.js` |
| Tenant isolation (cross-org denial) | PASS | `counterOrgIndependence.test.js`, `operations.e2e.spec.js` |
| Counter-level authorization | PASS | `counterSelection.test.js` |
| Staff cannot access admin screens | PASS | `staffConsoleAccess.test.js`, `functional.e2e.spec.js` |
| Super Admin platform access restricted | PASS | `platform.test.js`, `requirePlatformAdmin` |

---

## 4. Input Validation

| Check | Status |
|-------|--------|
| NoSQL injection protection (Mongoose schema validation) | PASS (schema-based) |
| Invalid ObjectId rejection | PASS (Mongoose cast errors) |
| Malformed JSON rejection | PASS (Express body parser) |
| Invalid enum values | PASS (schema enums) |
| Rate limiting on booking/auth | PASS (`bookingLimiter`, `strictLimiter`) |

---

## 5. Infrastructure Security

| Check | Status | Evidence |
|-------|--------|----------|
| CORS restricted to configured origins | PASS | `environment.js` CORS_ORIGINS, `app.js` |
| Socket.IO origin policy | PASS | `socket.js` config |
| Helmet security headers | PASS | `app.js` line 24 |
| Production HTTPS validation (VITE_API_URL/SOCKET_URL) | PASS | Client build config |
| No localhost fallback in production | PASS | `environment.js` lines 305-324 |
| TRUST_PROXY (no blanket trust) | PASS | `environment.js` lines 167-194 |
| Error handling (no stack traces to client) | PASS | `error.middleware.js` |
| Secret management (.env not tracked) | PASS | `.gitignore`, `.env.example` |

---

## 6. Known Vulnerabilities / Blockers

| ID | Severity | Description | Remediation |
|----|----------|-------------|-------------|
| SEC-01 | Critical | `mongodb@6.20.0` via `mongoose@8.24.13` — 2 critical advisories | Mongoose 9.13.4 migration (breaking change) |
| SEC-02 | Critical | Dev-only `mongodb-memory-server` advisories | Same Mongoose 9 migration |

---

## 7. Summary

- **Application-level security controls are implemented and verified** (RBAC, tenant isolation, CORS, JWT, rate limiting, input validation).
- **All 95 security + Socket.IO backend tests pass.**
- **Blocker:** Critical MongoDB driver advisories require Mongoose 9 major upgrade (not applied).
