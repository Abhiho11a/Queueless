# QueueLess — Accessibility Report

**Generated:** 2026-12-14  
**Scope:** Automated accessibility review of the QueueLess frontend

---

## 1. Automated Accessibility Tooling

`@axe-core/playwright` has been installed and an accessibility E2E spec created at
`client/e2e/specs/accessibility.e2e.spec.js`.

**Status:** NOT RUN — the spec requires the Playwright E2E stack (isolated backend
+ frontend), which is blocked on this machine by Windows Application Control
preventing `mongod.exe` from spawning via MongoMemoryServer.

When the environment blocker is resolved, run:
```powershell
cd client
npx playwright test -c e2e/playwright.config.js accessibility.e2e.spec.js
```

The spec scans three public pages (landing, login, register) for WCAG 2.2 A/AA
and Section 508 violations, asserting zero critical and zero serious impact
violations.

---

## 2. Manual Accessibility Observations (from source review)

### Positive findings
- Semantic HTML structure with `<header>`, `<nav>`, `<main>`, `<section>`, `<footer>` landmarks.
- ARIA labels on buttons (e.g., `aria-label="Toggle menu"` on mobile nav).
- Form fields use associated `<label>` elements in the shared `FormField` component.

### Areas requiring verification
| Area | Concern | Status |
|------|---------|--------|
| Form labels | Input fields use associated `<label>` elements | Needs axe-core verification |
| Button names | Buttons have visible text or `title` attributes | Needs axe-core verification |
| Keyboard navigation | Tab order through forms and modals | Needs manual + automated verification |
| Focus visibility | Focus rings on interactive elements | Needs automated verification |
| Modal focus management | Modals trap focus and restore focus on close | Needs manual verification |
| Heading hierarchy | `<h1>` → `<h2>` → `<h3>` ordering on pages | Needs automated verification |
| Color contrast | Text vs background contrast ratios | Needs axe-core verification |
| Alternative text | Icons use `aria-hidden` or labels where decorative | Needs automated verification |
| Screen reader announcements | Dynamic queue updates announced | Needs manual verification |
| Reduced motion | `animate-spin`, `animate-pulse` respects `prefers-reduced-motion` | Needs manual verification |

---

## 3. Status

**NOT RUN** — blocked by Windows Application Control preventing MongoMemoryServer
from launching `mongod.exe`. No axe-core violations can be reported until the
E2E stack runs successfully.
