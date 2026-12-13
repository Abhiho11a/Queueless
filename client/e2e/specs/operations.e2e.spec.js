import { test, expect } from '../fixtures.js';

const PASSWORD = 'Password123!';
const APP = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';

async function login(page, email, password = PASSWORD) {
  await page.goto(`${APP}/login`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes('/login')),
    page.click('button[type="submit"]:has-text("Sign In")'),
  ]);
}

/** Force-cancel any leftover ACTIVE ticket for the logged-in customer. */
async function cancelLeftoverTicket(page) {
  await page.goto(`${APP}/customer/my-queue`);
  const leaveBtn = page.getByRole('button', { name: /Leave Queue|Clear ticket/i });
  const doneBtn = page.getByRole('button', { name: /I'm done/i });
  const noActive = page.getByText('No Active Token');
  await expect(leaveBtn.or(doneBtn).or(noActive)).toBeVisible({ timeout: 20000 });
  if (await leaveBtn.isVisible().catch(() => false)) {
    page.once('dialog', (d) => d.accept());
    await leaveBtn.click();
    await expect(noActive).toBeVisible({ timeout: 15000 });
  } else if (await doneBtn.isVisible().catch(() => false)) {
    await doneBtn.click();
    await expect(noActive).toBeVisible({ timeout: 15000 });
  }
}

/** Real customer join via the UI. Returns the issued token number. */
async function joinAcmeQueue(page) {
  await cancelLeftoverTicket(page);
  await page.goto(`${APP}/org/acme-services/services`);
  await expect(page.getByText('General Service').first()).toBeVisible({ timeout: 15000 });
  // Target the "General Service" card by its NAME heading (exact). The owner
  // test may have created an E2E service that sorts BEFORE "General Service",
  // and that E2E card also shows a "General Services" department badge — so a
  // substring hasText: 'General Service' matches both cards and .first() picks
  // the wrong one. Matching the service name heading exactly is unambiguous.
  const generalServiceCard = page
    .locator('.group')
    .filter({ has: page.getByRole('heading', { name: 'General Service', exact: true }) });
  await generalServiceCard.locator('a[href*="/join/"]').click();
  await expect(page.getByText('Issue Digital Ticket')).toBeVisible({ timeout: 15000 });
  await page.click('button[type="submit"]:has-text("Issue Digital Ticket")');
  const tokenLocator = page.locator('body').getByText(/\b[A-Z]{2,4}-\d+\b/).first();
  await expect(tokenLocator).toBeVisible({ timeout: 20000 });
  const text = await tokenLocator.innerText();
  const m = text.match(/([A-Z]{2,4}-\d+)/);
  expect(m).toBeTruthy();
  return m[1];
}

/**
 * Organization Owner — create a service and a counter via the real admin UI.
 */
test('Organization Owner: create a service desk and a counter desk', async ({ page }) => {
  test.setTimeout(60_000);
  await login(page, 'owner@acme.test');
  await expect(page).toHaveURL(/\/workspace/);

  // Create a service on the (already-seeded) General department.
  await page.goto(`${APP}/admin/services`);
  await expect(page.getByText('Departments & Service Desks')).toBeVisible({ timeout: 15000 });
  const svcName = `E2E Service ${Date.now()}`;
  await page.fill('input[placeholder="e.g. General Consultation / Loan Inquiry"]', svcName);
  await page.fill('input[placeholder="e.g. GEN / DOC / ACC"]', `E2E${Date.now() % 1000}`);
  await page.click('button:has-text("Register Service Desk")');
  await expect(page.getByText('Service created successfully!')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(svcName).first()).toBeVisible({ timeout: 15000 });

  // Create a counter through the current counter management form.
  await page.goto(`${APP}/admin/counters`);
  await expect(page.getByRole('heading', { name: /Counters/i }).first()).toBeVisible({ timeout: 15000 });
  const counterName = `E2E Counter ${Date.now()}`;
  await page.fill('input[placeholder="e.g. Counter 1, Teller Desk"]', counterName);
  await page.fill('input[placeholder="e.g. Cash Services, Support"]', 'General');
  await page.fill('input[placeholder="admin@organization.com"]', `counter-${Date.now()}@acme.test`);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole('button', { name: /Create Counter/i }).click();
  await expect(page.getByText('Counter created successfully!')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(counterName).first()).toBeVisible({ timeout: 15000 });
});

/**
 * ORG_WIDE Manager — create a service (permitted organization-wide operation).
 */
test('ORG_WIDE Manager: create a service (org-wide permitted operation)', async ({ page }) => {
  await login(page, 'manager.wide@acme.test');
  await expect(page).toHaveURL(/\/workspace/);
  await page.goto(`${APP}/admin/services`);
  await expect(page.getByText('Departments & Service Desks')).toBeVisible({ timeout: 15000 });
  const svcName = `E2E Wide ${Date.now()}`;
  await page.fill('input[placeholder="e.g. General Consultation / Loan Inquiry"]', svcName);
  await page.fill('input[placeholder="e.g. GEN / DOC / ACC"]', `W${Date.now() % 1000}`);
  await page.click('button:has-text("Register Service Desk")');
  await expect(page.getByText('Service created successfully!')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(svcName).first()).toBeVisible({ timeout: 15000 });
});

/**
 * Branch Manager — manage a permitted staff assignment (deactivate then reactivate).
 */
test('Branch Manager: deactivate and reactivate a staff assignment', async ({ page }) => {
  await login(page, 'branch.manager@acme.test');
  await expect(page).toHaveURL(/\/branch-workspace/);
  await page.goto(`${APP}/branch-workspace`);
  await expect(page).not.toHaveURL(/\/unauthorized/);

  // Open the Team tab, then the branch-assignment workbench.
  await page.getByRole('button', { name: /Team/i }).click();
  await page.getByRole('button', { name: /Branch Assignments/i }).click();
  await expect(page.getByText('Staff assignments').first()).toBeVisible({ timeout: 15000 });

  const deactivateBtn = page.getByRole('button', { name: 'Deactivate' }).first();
  if (await deactivateBtn.isVisible().catch(() => false)) {
    await deactivateBtn.click();
    await expect(page.getByRole('button', { name: 'Reactivate' }).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Reactivate' }).first().click();
    await expect(page.getByRole('button', { name: 'Deactivate' }).first()).toBeVisible({ timeout: 15000 });
  } else {
    // Already inactive -> reactivate then deactivate.
    await page.getByRole('button', { name: 'Reactivate' }).first().click();
    await expect(page.getByRole('button', { name: 'Deactivate' }).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Deactivate' }).first().click();
    await expect(page.getByRole('button', { name: 'Reactivate' }).first()).toBeVisible({ timeout: 15000 });
  }
});

/**
 * Staff — skip a waiting ticket and recall the currently-called ticket.
 */
test('Staff: skip a ticket after a real customer joins', async ({ browser }) => {
  test.setTimeout(60_000);
  const contexts = [];
  try {
    const customerCtx = await browser.newContext();
    contexts.push(customerCtx);
    const customerPage = await customerCtx.newPage();
    await login(customerPage, 'customer4@queueless.com');
    const tokenMatch = (await joinAcmeQueue(customerPage)).match(/([A-Z]{2,4}-\d+)/);
    expect(tokenMatch).toBeTruthy();

    const staffCtx = await browser.newContext();
    contexts.push(staffCtx);
    const staffPage = await staffCtx.newPage();
    await login(staffPage, 'staff@acme.test');
    await expect(staffPage).toHaveURL(/\/staff\/dashboard/);
    // Earlier owner tests create extra counters, so select the seeded counter
    // that serves General Service instead of relying on the dashboard default.
    await staffPage.locator('form select, select').filter({ has: staffPage.locator('option', { hasText: 'Counter A' }) }).selectOption({ label: 'Counter A' });
    await staffPage.getByRole('button', { name: 'ACTIVE', exact: true }).first().click();
    await expect(staffPage.locator('button:has-text("Call Next")')).toBeEnabled({ timeout: 20000 });

    // Call next then skip the ticket.
    await staffPage.click('button:has-text("Call Next")');
    await expect(staffPage.getByText(new RegExp(`Called ${tokenMatch[1]}`))).toBeVisible({ timeout: 20000 });
    await staffPage.click('button:has-text("Skip Ticket")');
    await expect(staffPage.getByText('Ticket skipped.')).toBeVisible({ timeout: 15000 });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

/**
 * Customer — accessing an invalid/foreign ticket detail must fail safely (no leak).
 */
test('Customer: foreign ticket access is denied (no leaked data)', async ({ page }) => {
  await login(page, 'customer3@queueless.com');
  await expect(page).toHaveURL(/\/directory/);
  // Navigate directly to a ticket detail URL without owning any such ticket.
  const deniedTicketResponse = page.waitForResponse((response) =>
    response.url().includes('/api/queues/entries/000000000000000000000000/track')
  );
  test.info().annotations.push({
    type: 'expected-http-status',
    description: 'GET /api/queues/entries/000000000000000000000000/track 404',
  });
  await page.goto(`${APP}/ticket/000000000000000000000000`);
  expect((await deniedTicketResponse).status()).toBe(404);
  // Must not land on a live/owned ticket; either redirected or denied/error UI.
  const body = await page.textContent('body');
  expect(body).not.toContain('Customer Name');
  await expect(page.locator('body')).not.toContainText('Internal Server Error');
});
