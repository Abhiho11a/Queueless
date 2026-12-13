import { test, expect } from '../fixtures.js';

/**
 * Phase 9 — Public Website / Landing Page Testing
 *
 * Verifies the root landing page and public discovery routes render correctly
 * in a real browser with no console errors or failed requests.
 */
test.describe('Landing page and public routes', () => {
  test('landing page loads with branding, nav, hero, features, how-it-works, solutions, CTA, footer', async ({ page }) => {
    await page.goto('/');

    // Branding
    await expect(page.getByRole('link', { name: /QueueLess/ })).toBeVisible();
    await expect(page.getByText('Smart Queue Platform')).toBeVisible();

    // Navbar links (header/navbar section only)
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('button', { name: 'Home' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Features' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'How It Works' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Solutions' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'About' })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: 'Log in' })).toBeVisible();
    await expect(page.locator('#home').getByRole('link', { name: /Get Started/ })).toBeVisible();

    // Hero section
    await expect(page.getByRole('heading', { name: /Your Time Matters/ })).toBeVisible();

    // Feature sections
    await expect(page.getByText('Core features')).toBeVisible();
    await expect(page.locator('#how-it-works').getByText('How it works')).toBeVisible();
    await expect(page.getByRole('heading', { name: /From discovery to service/ })).toBeVisible();
    await expect(page.locator('#solutions').getByText('Industry solutions')).toBeVisible();
    await expect(page.getByRole('heading', { name: /One platform\. Endless possibilities/ })).toBeVisible();

    // CTA buttons (hero section)
    await expect(page.locator('#home').getByRole('link', { name: /Get Started/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Explore the Platform/ })).toBeVisible();

    // Footer
    await expect(page.getByText(/QueueLess\. All rights reserved/)).toBeVisible();
  });

  test('organization directory page loads', async ({ page }) => {
    await page.goto('/directory');
    await expect(page.locator('body')).toBeVisible();
  });

  test('login and register links navigate correctly', async ({ page }) => {
    await page.goto('/');
    await page.locator('header').getByRole('link', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/.*\/login/);

    await page.goto('/');
    await page.getByRole('link', { name: /Get Started/ }).first().click();
    await expect(page).toHaveURL(/.*\/register/);
  });

  test('mobile navigation opens and closes', async ({ page }) => {
    await page.goto('/');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await expect(page.getByRole('button', { name: 'Home' })).toBeVisible();
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await expect(page.getByRole('button', { name: 'Home' })).toBeHidden();
  });
});
