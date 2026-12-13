# QueueLess — Accessibility Report

**Generated:** 2026-12-14  
**Scope:** Automated accessibility review of the QueueLess frontend

---

## 1. Automated Accessibility Tooling

No axe-core or equivalent automated accessibility scanner is integrated into the project. The existing `client/qa-*.cjs` scripts are manual QA probe scripts (Playwright-based navigation + screenshot capture), not accessibility scanners.

**Finding:** Automated WCAG 2.2 AA compliance testing is **NOT RUN** — no axe-core or equivalent tool is available in the repository.

---

## 2. Manual Accessibility Observations (from source review)

### Positive findings
- Semantic HTML structure with `<header>`, `<nav>`, `<main>`, `<section>`, `<footer>` landmarks.
- ARIA labels on buttons (e.g., `aria-label="Toggle menu"` on mobile nav).
- Skip-to-content not present (not required but beneficial).
- Color contrast uses Tailwind slate/indigo/amber palettes — contrast ratios need verification with a tool.

### Areas requiring verification
| Area | Concern | Status |
|------|---------|--------|
| Form labels | Input fields use associated `<label>` elements in FormField component | Needs automated verification |
| Button names | Buttons have visible text or icons with `title` attributes | Needs automated verification |
| Keyboard navigation | Tab order through forms and modals | Needs automated verification |
| Focus visibility | Focus rings on interactive elements | Needs automated verification |
| Modal focus management | Modals trap focus and restore focus on close | Needs automated verification |
| Heading hierarchy | `<h1>` → `<h2>` → `<h3>` ordering on pages | Needs automated verification |
| Color contrast | Text vs background contrast ratios | Needs automated verification |
| Alternative text | Icons use `aria-hidden` or labels where decorative | Needs automated verification |
| Screen reader announcements | Dynamic queue updates (Socket.IO) announced | Needs automated verification |
| Reduced motion | `animate-spin`, `animate-pulse` respects `prefers-reduced-motion` | Needs automated verification |

---

## 3. Recommendation

Integrate `@axe-core/playwright` or `axe-core` into the Playwright E2E suite and run automated accessibility scans on all major pages at desktop and mobile breakpoints. Address any WCAG 2.2 AA violations before production release.

---

## 4. Status

**NOT RUN** — no automated accessibility scanner available in the repository. Manual review only.
