# QueueLess — Environment Blocker Resolution Report

**Generated:** 2026-12-14  
**Branch:** `fix/mongoose-9-security-remediation`

---

## 1. Blocker Summary

**Problem:** MongoDB Memory Server attempts to launch `mongod-x64-win32-8.3.16.exe` on this Windows development machine. Windows Application Control policy blocks execution:

```
Program 'mongod-x64-win32-8.3.16.exe' failed to run:
An Application Control policy has blocked this file
```

Error: `spawn UNKNOWN` (errno -4094) when MongoMemoryServer calls `child_process.spawn()`.

**Impact:** All database-dependent tests cannot execute locally:
- Backend test suite (448 tests) — blocked
- Playwright E2E suite (28 tests) — blocked
- Socket.IO/security tests (95 tests) — blocked
- Accessibility tests — blocked

---

## 2. Root Cause

The MongoDB binary downloaded by MongoMemoryServer (`mongodb-memory-server@12.0.0`) is not on the Windows Application Control allowlist. The constraint prohibits:
- Disabling Windows Defender, AppLocker, WDAC, or Windows Application Control
- Renaming blocked executables to evade security policies
- Using production MongoDB databases for automated testing

---

## 3. Resolution Strategy

### Primary Resolution: CI on Ubuntu Linux

The blocker is Windows-specific. MongoMemoryServer works natively on Linux (no Application Control restriction on `mongod`). A GitHub Actions CI workflow (`queueless-ci.yml`) runs all tests on `ubuntu-latest`:

| Job | Runner | Database | Status |
|-----|--------|----------|--------|
| Backend Regression | ubuntu-latest | MongoMemoryServer (Linux) | Configured |
| Frontend Quality | ubuntu-latest | N/A (Vitest + jsdom) | Configured |
| Dependency Security | ubuntu-latest | N/A (audit only) | Configured |
| Browser E2E | ubuntu-latest | MongoMemoryServer (Linux) | Configured |
| Accessibility | ubuntu-latest | MongoMemoryServer (Linux) | Configured |
| Deployment Validation | ubuntu-latest | N/A (static validation) | Configured |

### Secondary Resolution: Portable Test Database Architecture

Created `server/tests/db-helper.js` supporting two modes:

| Mode | Environment Variable | Description |
|------|---------------------|-------------|
| Mode 1 (default) | None | MongoMemoryServer — isolated in-memory MongoDB (existing behavior) |
| Mode 2 | `TEST_MONGODB_URI` | Connect to explicitly configured isolated test MongoDB |

**Mode 2 is for:** Local Windows development where MongoMemoryServer is blocked, or dedicated isolated test databases (CI services, isolated Atlas test cluster).

**Production safety:** Production database names/URIs are explicitly rejected. Production credentials are never loaded by test scripts.

---

## 4. Changes Applied

### New file: `server/tests/db-helper.js`
- `createTestDb()` — creates test DB connection (Mode 1 or Mode 2)
- `createTestReplSet()` — creates single-node replica set for transaction tests
- `resolveTestDbMode()` — reads `TEST_DB_MODE` env var
- `isProductionUri()` — rejects production database URIs

### Updated: All 32 backend test files
- Replaced direct `MongoMemoryServer.create()` / `MongoMemoryReplSet` instantiation with `createTestDb()` / `createTestReplSet()`
- Default behavior preserved: Mode 1 (MongoMemoryServer) when `TEST_DB_MODE` is not set

### Updated: `server/scripts/e2e-server.cjs`
- Supports `TEST_MONGODB_URI` env var as alternative to MongoMemoryServer
- Used by Playwright E2E webServer

### New file: `.github/workflows/queueless-ci.yml`
- 6 CI jobs on Ubuntu: Backend, Frontend, Dependency Security, Browser E2E (3 browsers), Accessibility, Deployment
- Node.js 22.x (aligned with Render production runtime)
- No `continue-on-error` on required gates
- Artifact upload for test evidence

---

## 5. Local Execution Status

| Test Suite | Local (Windows) | CI (Ubuntu) |
|------------|-----------------|-------------|
| Backend (448 tests) | BLOCKED | Pending CI run |
| Frontend Vitest (14 tests) | PASS | Configured |
| Frontend lint | PASS | Configured |
| E2E (28 tests) | BLOCKED | Configured |
| Security/Socket.IO (95 tests) | BLOCKED | Configured |
| Accessibility | BLOCKED | Configured |

---

## 6. Next Steps

1. Push the `fix/mongoose-9-security-remediation` branch to trigger CI
2. Verify all CI jobs pass on Ubuntu
3. If CI passes, merge to main and prepare for staging deployment
4. If CI failures occur, investigate and fix (environment vs. code issues)
