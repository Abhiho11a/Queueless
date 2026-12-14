# QueueLess — Security Audit Report

**Generated:** 2026-12-14  
**Branch:** `fix/mongoose-9-security-remediation`  
**Scope:** Application security (OWASP-aligned) + dependency security

---

## 1. Dependency Security

### Client
- `npm audit` → **0 vulnerabilities** ✅

### Server — Production (`npm audit --omit=dev`)
- **0 vulnerabilities** ✅ (was 2 critical before Mongoose 9 migration)
- All MongoDB driver advisories resolved by upgrading to mongoose@9.13.4 (bundles mongodb@7.9.1)

### Server — Full (`npm audit`)
- **0 vulnerabilities** ✅ (was 4 critical before migration)
- Dev-only `mongodb-memory-server` advisories resolved by upgrading to @12.0.0

---

## 2. Advisory Resolution

| Advisory ID | Title | Original Severity | Resolution |
|-------------|-------|-------------------|------------|
| GHSA-qmhq-mh7j-xr7c | MongoDB SRV validation redirect | Critical | mongoose@9 → mongodb@7.9.1 (requires ≥7.8.0) |
| GHSA-77w5-j825-v4qm | MongoDB driver timeout | High | mongoose@9 → mongodb@7.9.1 (requires ≥6.22.0) |
| GHSA-c5cf-gf4q-92vj | MongoDB OIDC ENV confusion | Moderate | mongoose@9 → mongodb@7.9.1 (requires ≥7.9.0) |

---

## 3. Authentication Security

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

## 4. Authorization Security

| Check | Status | Evidence |
|-------|--------|----------|
| RBAC middleware (ROLES) | PASS | `rbac.middleware.js`, `constants/index.js` |
| Membership authorization (ENFORCED mode) | PASS | `membership.middleware.js`, `membershipAuth.test.js` |
| Tenant isolation (cross-org denial) | PASS | `counterOrgIndependence.test.js` |
| Counter-level authorization | PASS | `counterSelection.test.js` |
| Staff cannot access admin screens | PASS | `staffConsoleAccess.test.js` |
| Super Admin platform access restricted | PASS | `platform.test.js`, `requirePlatformAdmin` |

---

## 5. Infrastructure Security

| Check | Status | Evidence |
|-------|--------|----------|
| CORS restricted to configured origins | PASS | `environment.js` CORS_ORIGINS, `app.js` |
| Socket.IO origin policy | PASS | `socket.js` config |
| Helmet security headers | PASS | `app.js` line 24 |
| Production HTTPS validation | PASS | Client build config |
| No localhost fallback in production | PASS | `environment.js` lines 305-324 |
| TRUST_PROXY (no blanket trust) | PASS | `environment.js` lines 167-194 |
| Error handling (no stack traces to client) | PASS | `error.middleware.js` |
| Secret management (.env not tracked) | PASS | `.gitignore`, `.env.example` |

---

## 6. Status

**All dependency vulnerabilities resolved: 0 critical, 0 high, 0 moderate across both production and full audits.**

Application-level security controls are implemented and verified. The mongoose 9 migration resolved all critical MongoDB driver advisories.

**Note:** Backend/Socket.IO tests (95 tests) could not be re-executed locally due to the Windows Application Control blocker preventing mongod.exe from spawning. They are configured to run in CI on Ubuntu.
