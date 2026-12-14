# QueueLess — Frontend Component Test Report

**Generated:** 2026-12-14  
**Scope:** React component and context unit testing with Vitest + React Testing Library

---

## 1. Test Framework

| Item | Value |
|------|-------|
| Test runner | Vitest 5.1.2 |
| Rendering | React Testing Library + jsdom |
| Test files | `src/**/*.test.jsx`, `src/**/*.test.js` |
| Config | `client/vitest.config.js` |
| Setup | `client/vitest.setup.js` |

Dependencies added: `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`.

---

## 2. Test Results

| Test File | Tests | Passed | Failed | Status |
|-----------|-------|--------|--------|--------|
| `src/context/AuthContext.test.jsx` | 4 | 4 | 0 | PASS |
| `src/components/common/ProtectedRoute.test.jsx` | 5 | 5 | 0 | PASS |
| `src/components/customer/CounterCards.test.jsx` | 5 | 5 | 0 | PASS |
| **Total** | **14** | **14** | **0** | **PASS** |

---

## 3. Test Coverage by Component

### AuthContext (`src/context/AuthContext.test.jsx`)
- Starts unauthenticated with no token
- Login sets authenticated state and stores token in localStorage
- Register creates account and authenticates
- Logout clears authentication and localStorage

### ProtectedRoute (`src/components/common/ProtectedRoute.test.jsx`)
- Renders children when authenticated and role allowed
- Navigates to /login when not authenticated
- Navigates to /unauthorized when role not allowed
- Shows loading state while session is being verified
- Redirects to /auth/change-password when mustChangePassword and not on that page

### CounterCards (`src/components/customer/CounterCards.test.jsx`)
- Renders active counters as selectable
- Renders inactive counters as "Closed for now" (not removed)
- Does not allow selecting inactive counters
- Shows "All counters are closed for now" when all counters inactive
- Calls onSelectCounter when active counter clicked

---

## 4. Command

```powershell
cd client
npm run test:unit
```

Exit code: 0
