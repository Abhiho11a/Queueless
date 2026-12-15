import { test, expect } from '../fixtures.js';

const PASSWORD = 'Password123!';
const APP = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';

async function login(page, email) {
  await page.goto(`${APP}/login`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('/login')),
    page.click('button[type="submit"]:has-text("Sign In")'),
  ]);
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

async function openBookingForm(page) {
  await page.goto(`${APP}/org/acme-services/services`);
  const serviceCard = page.locator('.group').filter({
    has: page.getByRole('heading', { name: 'General Service', exact: true }),
  });
  await expect(serviceCard).toBeVisible();
  await serviceCard.getByRole('link', { name: 'Schedule Appointment' }).click();
  await expect(page.getByRole('heading', { name: 'Schedule Appointment' })).toBeVisible();
}

async function bookFromForm(page, { name, date }) {
  await page.locator('input[type="date"]').fill(date);
  const slot = page.locator('button').filter({ hasText: /^\d{2}:\d{2}$/ }).first();
  await expect(slot).toBeVisible({ timeout: 20_000 });
  await expect(slot).toBeEnabled();
  await slot.click();
  await page.getByPlaceholder('e.g. Sarah Connor').fill(name);
  await page.getByPlaceholder('+1 (555) 019-2834').fill('+1-555-0100');
  await page.getByRole('button', { name: 'Confirm Appointment Reservation' }).click();
  await expect(page).toHaveURL(/\/my-appointments$/);
  await expect(page.getByText('General Service', { exact: true })).toBeVisible();
}

function getUtcDate(offsetDays = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

test('Customer books, views and cancels an eligible appointment', async ({ page }, testInfo) => {
  await login(page, 'customer7@queueless.com');
  await openBookingForm(page);
  const projectOffset = ['chromium', 'firefox', 'webkit'].indexOf(testInfo.project.name) + 1;
  const appointmentDate = getUtcDate(projectOffset);
  await bookFromForm(page, { name: `Customer Seven ${testInfo.project.name}`, date: appointmentDate });

  const appointmentCard = page.getByRole('article').filter({ has: page.getByText(appointmentDate, { exact: true }) });
  await expect(appointmentCard.getByText('BOOKED', { exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await appointmentCard.getByTitle('Cancel Reservation').click();
  await expect(page.getByText('Appointment Cancelled')).toBeVisible();
});

test('Staff confirms and checks in a customer appointment through the existing queue workflow', async ({ browser, page }, testInfo) => {
  test.setTimeout(90_000);
  const staffContext = await browser.newContext();
  const staffPage = await staffContext.newPage();
  const appointmentCustomerName = `Customer Eight ${testInfo.project.name}`;
  try {
    await login(page, 'customer8@queueless.com');
    await cancelLeftoverTicket(page);
    await openBookingForm(page);
    await bookFromForm(page, { name: appointmentCustomerName, date: getUtcDate() });

    await login(staffPage, 'staff@acme.test');
    await expect(staffPage).toHaveURL(/\/staff\/dashboard/);
    await staffPage.getByRole('button', { name: 'Appointments', exact: true }).click();
    const appointmentCard = staffPage.getByText(appointmentCustomerName, { exact: true }).locator('xpath=../..');
    await expect(appointmentCard).toBeVisible({ timeout: 20_000 });

    await appointmentCard.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(appointmentCard.getByText('CONFIRMED', { exact: true })).toBeVisible();
    await appointmentCard.getByRole('button', { name: 'Check in', exact: true }).click();
    await expect(staffPage.getByText('IN_QUEUE', { exact: true })).toBeVisible();
    await expect(page.getByText('IN_QUEUE', { exact: true })).toBeVisible({ timeout: 20_000 });

    await page.getByRole('link', { name: /View Live Virtual Queue Ticket/ }).click();
    await expect(page).toHaveURL(/\/ticket\/[a-f\d]{24}$/i);

    await staffPage.getByRole('button', { name: 'Live Queue', exact: true }).click();
    await staffPage.getByRole('button', { name: 'ACTIVE', exact: true }).first().click();
    await expect(staffPage.getByRole('button', { name: 'Call Next' })).toBeEnabled({ timeout: 20_000 });
    await staffPage.getByRole('button', { name: 'Call Next' }).click();
    await expect(staffPage.getByText(/Called .*Customer Eight/)).toBeVisible({ timeout: 20_000 });
    await staffPage.getByRole('button', { name: 'Start Service' }).click();
    await expect(staffPage.getByText('Service started!')).toBeVisible();
    await staffPage.getByRole('button', { name: 'Complete' }).click();
    await expect(staffPage.getByText('Service completed!')).toBeVisible();
    await expect(page.getByText('Service Complete', { exact: true })).toBeVisible({ timeout: 20_000 });

    await page.goto(`${APP}/my-appointments`);
    const completedCard = page.getByRole('article').filter({ has: page.getByText(getUtcDate(), { exact: true }) });
    await expect(completedCard.getByText('COMPLETED', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([page.close(), staffContext.close()]);
  }
});

test('A customer cannot retrieve another customer appointment details', async ({ browser, page }) => {
  const unauthorizedContext = await browser.newContext();
  const unauthorizedPage = await unauthorizedContext.newPage();
  try {
    await login(page, 'customer7@queueless.com');
    await openBookingForm(page);
    await page.locator('input[type="date"]').fill(getUtcDate(2));
    const slot = page.locator('button').filter({ hasText: /^\d{2}:\d{2}$/ }).first();
    await expect(slot).toBeVisible();
    await slot.click();
    await page.getByPlaceholder('e.g. Sarah Connor').fill('Customer Seven');
    await page.getByPlaceholder('+1 (555) 019-2834').fill('+1-555-0100');
    const bookingResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/appointments/book' && response.status() === 201
    );
    await page.getByRole('button', { name: 'Confirm Appointment Reservation' }).click();
    const appointmentId = (await (await bookingResponse).json()).data._id;

    await login(unauthorizedPage, 'customer9@queueless.com');
    const denied = await unauthorizedPage.evaluate(async (id) => {
      const token = localStorage.getItem('queueless_token');
      const response = await fetch(`/api/appointments/my/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return { status: response.status, body: await response.json() };
    }, appointmentId);
    expect(denied.status).toBe(404);
    expect(denied.body.message).toMatch(/appointment not found/i);
  } finally {
    await Promise.all([page.close(), unauthorizedContext.close()]);
  }
});
