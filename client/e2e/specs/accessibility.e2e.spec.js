import { test, expect } from '../fixtures.js';
import AxeBuilder from '@axe-core/playwright';

/**
 * Phase F — Automated Accessibility Testing (WCAG 2.2 AA)
 *
 * Uses axe-core/playwright to scan key public pages for accessibility
 * violations. These tests require the isolated backend/frontend stack
 * (currently blocked on this machine by Windows Application Control
 * preventing mongod.exe from spawning via MongoMemoryServer).
 *
 * When the environment blocker is resolved, run:
 *   npx playwright test -c e2e/playwright.config.js accessibility.e2e.spec.js
 */

test.describe('Accessibility (axe-core WCAG 2.2 AA)', () => {
  test('Landing page has no critical or serious accessibility violations', async ({ page }) => {
    await page.goto('/');

    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'section508'])
      .analyze();

    const critical = results.violations.filter((v) => v.impact === 'critical');
    const serious = results.violations.filter((v) => v.impact === 'serious');

    expect(critical, `Critical accessibility violations: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
    expect(serious, `Serious accessibility violations: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
  });

  test('Login page has no critical or serious accessibility violations', async ({ page }) => {
    await page.goto('/login');

    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'section508'])
      .analyze();

    const critical = results.violations.filter((v) => v.impact === 'critical');
    const serious = results.violations.filter((v) => v.impact === 'serious');

    expect(critical, `Critical accessibility violations: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
    expect(serious, `Serious accessibility violations: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
  });

  test('Register page has no critical or serious accessibility violations', async ({ page }) => {
    await page.goto('/register');

    const results = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'section508'])
      .analyze();

    const critical = results.violations.filter((v) => v.impact === 'critical');
    const serious = results.violations.filter((v) => v.impact === 'serious');

    expect(critical, `Critical accessibility violations: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
    expect(serious, `Serious accessibility violations: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
  });
});
