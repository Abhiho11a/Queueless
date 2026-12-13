import { test, expect } from '../fixtures.js';

const PASSWORD = 'Password123!';
const APP = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';

/**
 * Authenticate a real browser session against the running QueueLess app.
 * Uses the real login form (#login-email / #login-password) and real auth API.
 */
async function login(page, email, password = PASSWORD) {
  await page.goto(`${APP}/login`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.click('button[type="submit"]:has-text("Sign In")');
}

/** Clear any leftover active token from an interrupted earlier run. */
async function cancelLeftoverTicket(page) {
  await page.goto(`${APP}/customer/my-queue`);
  const leaveBtn = page.getByRole('button', { name: /Leave Queue|Clear ticket/i });
  const doneBtn = page.getByRole('button', { name: /I'm done/i });
  const noActive = page.getByText('No Active Token');
  await expect(leaveBtn.or(doneBtn).or(noActive)).toBeVisible({ timeout: 20_000 });
  if (await leaveBtn.isVisible().catch(() => false)) {
    page.once('dialog', (d) => d.accept());
    await leaveBtn.click();
    await expect(noActive).toBeVisible({ timeout: 15_000 });
  } else if (await doneBtn.isVisible().catch(() => false)) {
    await doneBtn.click();
    await expect(noActive).toBeVisible({ timeout: 15_000 });
  }
}

test.describe('Phase 2.7 authenticated browser journeys', () => {
  test('Super Admin: login, open platform workspace, view organizations', async ({ page }) => {
    await login(page, 'root@queueless.com');
    await expect(page).toHaveURL(/\/super-admin\/dashboard/);
    await expect(page.getByText('Super Admin Workspace')).toBeVisible();
    // Open the Organizations section (platform admin capability).
    await page.getByRole('button', { name: /Organizations/i }).first().click();
    await expect(page.getByText('Metro Tech Store').first()).toBeVisible({ timeout: 15000 });

    const logoutResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/api/auth/logout')
    );
    await page.getByRole('button', { name: /^(Log ?out|Sign out)$/i }).click();
    const logoutResponse = await logoutResponsePromise;
    expect(logoutResponse.ok()).toBeTruthy();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Verifying your session...')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('queueless_token'))).toBeNull();
  });

  test('Organization Owner: login, select/find workspace, view org overview', async ({ page }) => {
    await login(page, 'owner@acme.test');
    await expect(page).toHaveURL(/\/workspace/);
    await expect(page.getByText('Acme Services').first()).toBeVisible({ timeout: 15000 });
    // Owner must NOT be able to open the Super Admin platform.
    await page.goto(`${APP}/super-admin/dashboard`);
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test('ORG_WIDE Manager: login and selected workspace; denied from super-admin', async ({ page }) => {
    await login(page, 'manager.wide@acme.test');
    await expect(page).toHaveURL(/\/workspace/);
    await page.goto(`${APP}/super-admin/dashboard`);
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test('SELECTED_BRANCHES Manager: login and selected workspace; denied from super-admin', async ({ page }) => {
    await login(page, 'manager.north@acme.test');
    await expect(page).toHaveURL(/\/workspace/);
    await page.goto(`${APP}/super-admin/dashboard`);
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test('Branch Manager: login, open assigned branch workspace', async ({ page }) => {
    await login(page, 'branch.manager@acme.test');
    await expect(page).toHaveURL(/\/branch-workspace/);
    await page.goto(`${APP}/branch-workspace`);
    // Membership-gated branch workspace must not 404/deny for a branch manager.
    await expect(page).not.toHaveURL(/\/unauthorized/);
  });

  test('Staff: login, open staff console', async ({ page }) => {
    await login(page, 'staff@acme.test');
    await expect(page).toHaveURL(/\/staff\/dashboard/);
    // Staff must not access admin/super-admin areas.
    await page.goto(`${APP}/super-admin/dashboard`);
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test('Customer: login, browse public directory, open a service org, obtain a token, track queue', async ({ page }) => {
    await login(page, 'customer@queueless.com');
    await expect(page).toHaveURL(/\/directory/);
    await page.goto(`${APP}/directory`);
    await expect(page.getByText('Acme Services').first()).toBeVisible({ timeout: 15000 });

    // Open the org detail page.
    await page.goto(`${APP}/org/acme-services`);
    await expect(page.getByText('Acme Services').first()).toBeVisible({ timeout: 15000 });

    // Open a service and obtain a token through the real customer flow.
    await cancelLeftoverTicket(page);
    await page.goto(`${APP}/org/acme-services/services`);
    const serviceCard = page
      .locator('.group')
      .filter({ has: page.getByRole('heading', { name: 'General Service', exact: true }) });
    await expect(serviceCard).toBeVisible({ timeout: 15000 });
    await serviceCard.locator('a[href*="/join/"]').click();
    await expect(page.getByText('Issue Digital Ticket')).toBeVisible({ timeout: 15000 });
    await page.click('button[type="submit"]:has-text("Issue Digital Ticket")');

    const tokenLocator = page.locator('body').getByText(/\b[A-Z]{2,4}-\d+\b/).first();
    await expect(tokenLocator).toBeVisible({ timeout: 20000 });
    const tokenMatch = (await tokenLocator.innerText()).match(/([A-Z]{2,4}-\d+)/);
    expect(tokenMatch).toBeTruthy();

    await page.goto(`${APP}/customer/my-queue`);
    await expect(page.getByText(tokenMatch[1]).first()).toBeVisible({ timeout: 15000 });

    // Customer cannot reach admin workspace.
    await page.goto(`${APP}/admin/dashboard`);
    await expect(page).toHaveURL(/\/unauthorized/);
  });

  test('Unauthenticated user is redirected to login for protected routes', async ({ page }) => {
    await page.goto(`${APP}/admin/dashboard`);
    await expect(page).toHaveURL(/\/login/);
  });
});
