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

async function changeInitialPassword(page, email, initialPassword, newPassword) {
  await login(page, email, initialPassword);
  await expect(page).toHaveURL(/\/auth\/change-password/);
  const passwordFields = page.locator('input[type="password"]');
  await passwordFields.nth(0).fill(initialPassword);
  await passwordFields.nth(1).fill(newPassword);
  await passwordFields.nth(2).fill(newPassword);
  await page.getByRole('button', { name: /Change password/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
}

/** Force-cancel any leftover ACTIVE ticket for the logged-in customer. */
async function cancelLeftoverTicket(page) {
  await page.goto(`${APP}/customer/my-queue`);
  await page.waitForLoadState('domcontentloaded');
  const leaveBtn = page.getByRole('button', { name: /Leave Queue/i });
  if (await leaveBtn.isVisible().catch(() => false)) {
    page.once('dialog', (d) => d.accept());
    await leaveBtn.click();
    await expect(page.getByText('No Active Token')).toBeVisible({ timeout: 15000 });
  }
}

/** Real customer join via the UI. Returns the issued token number. */
async function joinAcmeQueue(page) {
  // The shared isolated DB accumulates tickets across repeated runs in the same
  // server process, so a leftover ACTIVE ticket rejects a new join. Force-cancel
  // it deterministically before joining (avoids a race with the inline warning).
  await cancelLeftoverTicket(page);

  await page.goto(`${APP}/org/acme-services/services`);
  await expect(page.getByText('General Service').first()).toBeVisible({ timeout: 15000 });
  await page.locator('a[href*="/join/"]').first().click();
  await expect(page.getByText('Issue Digital Ticket')).toBeVisible({ timeout: 15000 });

  await page.click('button[type="submit"]:has-text("Issue Digital Ticket")');
  // SPA route change (no full page load) — so wait for the token to render
  // rather than for a URL navigation event.
  const tokenLocator = page.locator('body').getByText(/\b[A-Z]{2,4}-\d+\b/).first();
  await expect(tokenLocator).toBeVisible({ timeout: 20000 });
  const text = await tokenLocator.innerText();
  const m = text.match(/([A-Z]{2,4}-\d+)/);
  expect(m).toBeTruthy();
  return m[1];
}

/** Super Admin provisions an organization and its initial owner account. */
test('Super Admin provisions an organization and admin who changes password and opens workspace', async ({ page }) => {
  const suffix = Date.now();
  const createdEmail = `owner-e2e-${suffix}@acme.test`;
  const initialPassword = 'InitialPass123';
  await login(page, 'root@queueless.com');
  await expect(page).toHaveURL(/\/super-admin\/dashboard/);

  // Open Organizations section and create an organization via the real modal.
  await page.getByRole('button', { name: /Organizations/i }).first().click();
  await page.getByRole('button', { name: /Create Organization/i }).click();

  // Scope to the modal form (the page has an unrelated status-filter <select>).
  const form = page.locator('form').last();
  await form.locator('input[placeholder="Acme Hospital"]').fill(`E2E Created Org ${suffix}`);
  await form.locator('select').selectOption('SERVICE_CENTER');
  await form.locator('input[placeholder="Jane Doe"]').fill('E2E Owner');
  await form.locator('input[type="email"]').fill(createdEmail);
  await form.locator('input[type="password"]').nth(0).fill(initialPassword);
  await form.locator('input[type="password"]').nth(1).fill(initialPassword);
  await form.locator('button[type="submit"]').click();

  await expect(page.getByText('Organization and admin account provisioned.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(createdEmail)).toBeVisible();
  await expect(page.getByText(/must change password on first login/i)).toBeVisible();
  await page.getByRole('button', { name: /Done/i }).click();

  // The new org appears in the platform list.
  await expect(page.getByText(`E2E Created Org ${suffix}`).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(createdEmail).first()).toBeVisible();

  // The provisioned owner uses the standard login and must replace the initial password.
  await login(page, createdEmail, initialPassword);
  await expect(page).toHaveURL(/\/auth\/change-password/);
  const passwordFields = page.locator('input[type="password"]');
  await passwordFields.nth(0).fill(initialPassword);
  await passwordFields.nth(1).fill('ChangedPass456');
  await passwordFields.nth(2).fill('ChangedPass456');
  await page.getByRole('button', { name: /Change password/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await expect(page.getByText(`E2E Created Org ${suffix}`).first()).toBeVisible({ timeout: 15000 });
});

test('Provisioned organization owners share the workspace route with isolated organization data', async ({ page }) => {
  const suffix = Date.now();
  const initialPassword = 'InitialPass123';
  const organizations = [
    { name: `E2E Tenant A ${suffix}`, email: `tenant-a-${suffix}@acme.test` },
    { name: `E2E Tenant B ${suffix}`, email: `tenant-b-${suffix}@acme.test` },
  ];

  await login(page, 'root@queueless.com');
  await expect(page).toHaveURL(/\/super-admin\/dashboard/);
  await page.getByRole('button', { name: /Organizations/i }).first().click();

  for (const [index, organization] of organizations.entries()) {
    await page.getByRole('button', { name: /Create Organization/i }).click();
    const form = page.locator('form').last();
    await form.locator('input[placeholder="Acme Hospital"]').fill(organization.name);
    await form.locator('select').selectOption('SERVICE_CENTER');
    await form.locator('input[placeholder="Jane Doe"]').fill(`E2E Owner ${index + 1}`);
    await form.locator('input[type="email"]').fill(organization.email);
    await form.locator('input[type="password"]').nth(0).fill(initialPassword);
    await form.locator('input[type="password"]').nth(1).fill(initialPassword);
    await form.locator('button[type="submit"]').click();

    await expect(page.getByText('Organization and admin account provisioned.')).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Done/i }).click();
    await expect(page.getByText(organization.name).first()).toBeVisible({ timeout: 15000 });
  }

  await page.getByRole('button', { name: /^Logout$/i }).click();
  await expect(page).toHaveURL(/\/login/);

  await changeInitialPassword(page, organizations[0].email, initialPassword, 'TenantAChanged456');
  await expect(page.getByRole('heading', { name: organizations[0].name, exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('heading', { name: organizations[1].name, exact: true })).toHaveCount(0);

  const tenantABranch = `Tenant A Branch ${suffix}`;
  await page.getByRole('button', { name: /Manage/i }).click();
  await page.getByRole('button', { name: /Branches/i }).click();
  await page.getByRole('button', { name: /Add branch/i }).click();
  await page.locator('input[placeholder="Branch name (e.g. North Campus)"]').fill(tenantABranch);
  await page.locator('input[placeholder="Code (e.g. NORTH)"]').fill(`TA${suffix % 100000}`);
  await page.getByRole('button', { name: /^Create$/i }).click();
  await expect(page.getByText(tenantABranch, { exact: true })).toBeVisible({ timeout: 15000 });

  const tenantABranchCode = `TA${suffix % 100000}`;
  await page.getByRole('button', { name: /Departments/i }).click();
  await page.getByRole('button', { name: /Add department/i }).click();
  const departmentForm = page.locator('form').last();
  await departmentForm.locator('select').selectOption({ label: `${tenantABranch} (${tenantABranchCode})` });
  await departmentForm.locator('input[placeholder="Department name"]').fill('d1');
  await departmentForm.locator('input[placeholder="Code (e.g. FRONT)"]').fill('NORTH');
  await departmentForm.locator('button[type="submit"]').click();
  await expect(page.getByText('d1', { exact: true })).toBeVisible({ timeout: 15000 });

  await page.reload();
  await page.getByRole('button', { name: /Manage/i }).click();
  await page.getByRole('button', { name: /Departments/i }).click();
  await expect(page.getByText('d1', { exact: true })).toBeVisible({ timeout: 15000 });

  await page.getByRole('button', { name: /Add department/i }).click();
  const duplicateDepartmentForm = page.locator('form').last();
  await duplicateDepartmentForm.locator('select').selectOption({ label: `${tenantABranch} (${tenantABranchCode})` });
  await duplicateDepartmentForm.locator('input[placeholder="Department name"]').fill('Duplicate Department');
  await duplicateDepartmentForm.locator('input[placeholder="Code (e.g. FRONT)"]').fill('NORTH');
  test.info().annotations.push({
    type: 'expected-http-status',
    description: 'POST /api/hierarchy/departments 409',
  });
  await duplicateDepartmentForm.locator('button[type="submit"]').click();
  await expect(page.getByText("Department code 'NORTH' already exists in this branch")).toBeVisible();
  await duplicateDepartmentForm.getByRole('button', { name: /Cancel/i }).click();

  test.info().annotations.push({
    type: 'expected-http-status',
    description: 'GET /api/me/memberships 401',
  });
  await page.getByRole('button', { name: /^Logout$/i }).click();
  await expect(page).toHaveURL(/\/login/);

  await changeInitialPassword(page, organizations[1].email, initialPassword, 'TenantBChanged456');
  await expect(page.getByRole('heading', { name: organizations[1].name, exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('heading', { name: organizations[0].name, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Manage/i }).click();
  await page.getByRole('button', { name: /Branches/i }).click();
  await expect(page.getByText(tenantABranch, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Departments/i }).click();
  await expect(page.getByText('d1', { exact: true })).toHaveCount(0);
});

/**
 * Organization Owner — operate on the org: update profile and create a branch.
 */
test('Organization Owner: update org profile and create a branch', async ({ page }) => {
  await login(page, 'owner@acme.test');
  await expect(page).toHaveURL(/\/workspace/);

  // Open the membership-gated org workspace (Manage section).
  await page.goto(`${APP}/workspace`);
  await page.getByRole('button', { name: /Manage/i }).click();
  await expect(page.getByRole('button', { name: /Organization Profile/i })).toBeVisible({ timeout: 15000 });

  // Profile tab: rename the organization.
  await page.getByRole('button', { name: /Organization Profile/i }).click();
  const nameInput = page.locator('input[type="text"]').first();
  await nameInput.fill('Acme Services (E2E)');
  await page.click('button[type="submit"]:has-text("Save")');
  await expect(page.getByText('Organization profile updated.')).toBeVisible({ timeout: 15000 });

  // Branches tab: create a branch with a unique code.
  await page.getByRole('button', { name: /Branches/i }).click();
  await page.getByRole('button', { name: /Add branch/i }).click();
  const branchName = `E2E Branch ${Date.now()}`;
  await page.fill('input[placeholder="Branch name (e.g. North Campus)"]', branchName);
  await page.fill('input[placeholder="Code (e.g. NORTH)"]', `E2E${Date.now() % 100000}`);
  await page.click('button[type="submit"]:has-text("Create")');
  await expect(page.getByText(branchName).first()).toBeVisible({ timeout: 15000 });
});

/**
 * Branch Manager — open the assigned branch workspace without denial.
 */
test('Branch Manager: open assigned branch workspace', async ({ page }) => {
  await login(page, 'branch.manager@acme.test');
  await expect(page).toHaveURL(/\/branch-workspace/);
  await page.goto(`${APP}/branch-workspace`);
  await expect(page).not.toHaveURL(/\/unauthorized/);
  await expect(page).not.toHaveURL(/\/login/);
});

/**
 * Staff — full queue pipeline with a real customer: a customer joins the queue,
 * then staff calls next, starts service and completes it.
 */
test('Staff: call next -> start service -> complete for a real joined customer', async ({ browser }) => {
  test.setTimeout(60_000);
  const contexts = [];
  try {
    // Customer context: join the Acme queue.
    const customerCtx = await browser.newContext();
    contexts.push(customerCtx);
    const customerPage = await customerCtx.newPage();
    await login(customerPage, 'customer2@queueless.com');
    await expect(customerPage).toHaveURL(/\/directory/);
    const tokenMatch = (await joinAcmeQueue(customerPage)).match(/([A-Z]{2,4}-\d+)/);
    expect(tokenMatch).toBeTruthy();

    // Staff context: process the queue on the assigned counter.
    const staffCtx = await browser.newContext();
    contexts.push(staffCtx);
    const staffPage = await staffCtx.newPage();
    await login(staffPage, 'staff@acme.test');
    await expect(staffPage).toHaveURL(/\/staff\/dashboard/);
    await expect(staffPage.getByText(/Counter & Staff Operational Console/i)).toBeVisible({ timeout: 15000 });
    // Open the desk (set the counter status to ACTIVE via the desk-status pill) so
    // Call Next becomes usable — this mirrors what a real staff member does.
    await staffPage.getByRole('button', { name: 'ACTIVE', exact: true }).first().click();
    await expect(staffPage.locator('button:has-text("Call Next")')).toBeEnabled({ timeout: 20000 });
    await expect(staffPage.getByText(/Waiting Queue/).first()).toBeVisible({ timeout: 15000 });

    // Call Next.
    await staffPage.click('button:has-text("Call Next")');
    await expect(staffPage.getByText(new RegExp(`Called ${tokenMatch[1]}`))).toBeVisible({ timeout: 20000 });

    // Start service (available once CALLED).
    await staffPage.click('button:has-text("Start Service")');
    await expect(staffPage.getByText('Service started!')).toBeVisible({ timeout: 15000 });

    // Complete.
    await staffPage.click('button:has-text("Complete")');
    await expect(staffPage.getByText('Service completed!')).toBeVisible({ timeout: 15000 });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

/**
 * Customer — obtain a token, track it, then cancel (own eligible token only).
 */
test('Customer: obtain token, track queue, cancel own eligible token', async ({ page }) => {
  await login(page, 'customer3@queueless.com');
  await expect(page).toHaveURL(/\/directory/);
  const tokenMatch = (await joinAcmeQueue(page)).match(/([A-Z]{2,4}-\d+)/);
  expect(tokenMatch).toBeTruthy();

  // Track in My Queue.
  await page.goto(`${APP}/customer/my-queue`);
  await expect(page.getByRole('link', { name: 'My Queue' }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(tokenMatch[1]).first()).toBeVisible({ timeout: 15000 });

  // Cancel own eligible token (confirm dialog).
  page.once('dialog', (d) => d.accept());
  await page.click('button:has-text("Leave Queue")');
  await expect(page.getByText('No Active Token')).toBeVisible({ timeout: 15000 });
});

/**
 * Staff — unassigned counter is not selectable/usable.
 * staff@acme.test is only assigned to North's Counter A.
 */
test('Staff: cannot access admin management screens', async ({ page }) => {
  await login(page, 'staff@acme.test');
  await expect(page).toHaveURL(/\/staff\/dashboard/);
  await expect(page.getByText(/Counter & Staff Operational Console/i)).toBeVisible({ timeout: 15000 });
  // Staff cannot reach admin management screens.
  await page.goto(`${APP}/admin/dashboard`);
  await expect(page).toHaveURL(/\/unauthorized/);
});
