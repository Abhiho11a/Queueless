import { test, expect, isCancelledRequest, observeDocumentTeardown } from '../fixtures.js';

const PASSWORD = 'Password123!';
const APP = process.env.E2E_BASE_URL || 'http://127.0.0.1:5174';
const SOCKET_EVENT_TIMEOUT = 20_000;

async function login(page, email) {
  await page.goto(`${APP}/login`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('/login')),
    page.click('button[type="submit"]:has-text("Sign In")'),
  ]);
}

function observeSocketEvents(page, { capturePolling = false } = {}) {
  const events = [];
  const waiters = new Set();
  const closeWaiters = new Set();
  const transportReadErrors = [];
  let closedSocketCount = 0;

  const recordPackets = (payload) => {
    const frame = typeof payload === 'string'
      ? payload
      : Buffer.isBuffer(payload)
        ? payload.toString('utf8')
        : '';
    frame.split('\x1e').forEach((packetFrame) => {
      if (!packetFrame.startsWith('42')) return;

      let packet;
      try {
        packet = JSON.parse(packetFrame.slice(2));
      } catch {
        return;
      }

      if (!Array.isArray(packet) || typeof packet[0] !== 'string') return;
      const event = { index: events.length, name: packet[0], data: packet[1] };
      events.push(event);
      waiters.forEach((waiter) => waiter(event));
    });
  };

  page.on('websocket', (webSocket) => {
    webSocket.on('close', () => {
      closedSocketCount += 1;
      closeWaiters.forEach((waiter) => waiter(closedSocketCount));
    });
    webSocket.on('framereceived', ({ payload }) => recordPackets(payload));
  });
  if (capturePolling) {
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (!url.pathname.endsWith('/socket.io/') || response.request().method() !== 'GET') return;
      response.text()
        .then(recordPackets)
        .catch((error) => transportReadErrors.push(error.message));
    });
  }

  return {
    events,
    transportReadErrors,
    waitFor(name, predicate = () => true, afterIndex = -1) {
      const existing = events.find((event) => (
        event.index > afterIndex && event.name === name && predicate(event.data)
      ));
      if (existing) return Promise.resolve(existing.data);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiters.delete(onEvent);
          reject(new Error(`Timed out waiting for Socket.IO event "${name}"`));
        }, SOCKET_EVENT_TIMEOUT);

        const onEvent = (event) => {
          if (
            event.index <= afterIndex
            || event.name !== name
            || !predicate(event.data)
          ) return;
          clearTimeout(timer);
          waiters.delete(onEvent);
          resolve(event.data);
        };
        waiters.add(onEvent);
      });
    },
    get closedSocketCount() {
      return closedSocketCount;
    },
    waitForSocketClose(afterCount) {
      if (closedSocketCount > afterCount) return Promise.resolve(closedSocketCount);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          closeWaiters.delete(onClose);
          reject(new Error('Timed out waiting for the browser Socket.IO connection to close'));
        }, SOCKET_EVENT_TIMEOUT);

        const onClose = (count) => {
          if (count <= afterCount) return;
          clearTimeout(timer);
          closeWaiters.delete(onClose);
          resolve(count);
        };
        closeWaiters.add(onClose);
      });
    },
  };
}

function monitorAuxiliaryPage(page) {
  const isDocumentTeardown = observeDocumentTeardown(page);
  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    failedResponses: [],
  };
  const expectedResponses = new Set();

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const locationUrl = message.location().url;
    let locationPath = locationUrl;
    try {
      locationPath = new URL(locationUrl).pathname;
    } catch {
      // Keep the original location when it is not a URL.
    }
    const statusMatch = message.text().match(/status of (\d+)/);
    if (
      statusMatch
      && expectedResponses.has(`GET ${locationPath} ${Number(statusMatch[1])}`)
    ) return;
    diagnostics.consoleErrors.push(`${locationPath}: ${message.text()}`);
  });
  page.on('pageerror', (error) => diagnostics.pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || 'unknown failure';
    if (!isCancelledRequest(request)) {
      diagnostics.failedRequests.push(`${request.method()} ${request.url()}: ${failure}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    const path = new URL(response.url()).pathname;
    const key = `${response.request().method()} ${path} ${response.status()}`;
    if (!expectedResponses.has(key)) diagnostics.failedResponses.push(key);
  });

  return {
    diagnostics,
    unexpected() {
      return {
        ...diagnostics,
        consoleErrors: diagnostics.consoleErrors.filter(message => !isDocumentTeardown(message)),
        pageErrors: diagnostics.pageErrors.filter(message => !isDocumentTeardown(message)),
      };
    },
    expectResponse(method, path, status) {
      expectedResponses.add(`${method} ${path} ${status}`);
    },
  };
}

async function joinQueue(page) {
  // Clear any leftover active token from an interrupted earlier run.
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

  await page.goto(`${APP}/org/acme-services/services`);
  await expect(page.getByText('General Service').first()).toBeVisible({ timeout: 15_000 });
  const serviceCard = page
    .locator('.group')
    .filter({ has: page.getByRole('heading', { name: 'General Service', exact: true }) });
  await serviceCard.locator('a[href*="/join/"]').click();
  await expect(page.getByText('Issue Digital Ticket')).toBeVisible({ timeout: 15_000 });
  await page.click('button[type="submit"]:has-text("Issue Digital Ticket")');
  await expect(page).toHaveURL(/\/ticket\/[a-f\d]{24}$/i);
  await expect(page.locator('body').getByText(/\b[A-Z]{2,4}-\d+\b/).first()).toBeVisible();
  await expect(page.getByText('Waiting in Virtual Queue')).toBeVisible();
}

test('Customer receives live queue events from staff and private ticket rooms reject another customer', async ({ browser, page }, testInfo) => {
  test.setTimeout(90_000);
  const contexts = [];
  const customerSocket = observeSocketEvents(page);
  const auxiliaryDiagnostics = [];
  let unauthorizedSocket = null;
  let customerDocumentLoadCount = 0;
  page.on('load', () => {
    customerDocumentLoadCount += 1;
  });

  try {
    await login(page, 'customer5@queueless.com');
    await expect(page).toHaveURL(/\/directory/);
    await joinQueue(page);

    const ticketUrl = page.url();
    const entryId = new URL(ticketUrl).pathname.split('/').pop();
    const ticketRoom = `ticket:${entryId}`;
    const ticketDocumentLoadCount = customerDocumentLoadCount;
    const customerJoinedRoom = await customerSocket.waitFor(
      'room_joined',
      (data) => data?.room === ticketRoom
    );
    expect(customerJoinedRoom.room).toBe(ticketRoom);

    const initialTicketRoomJoinIndex = customerSocket.events.findIndex(
      (event) => event.name === 'room_joined' && event.data?.room === ticketRoom
    );
    const socketCloseCount = customerSocket.closedSocketCount;
    await page.context().setOffline(true);
    try {
      await customerSocket.waitForSocketClose(socketCloseCount);
    } finally {
      await page.context().setOffline(false);
    }
    const rejoinedTicketRoom = await customerSocket.waitFor(
      'room_joined',
      (data) => data?.room === ticketRoom,
      initialTicketRoomJoinIndex
    );
    expect(rejoinedTicketRoom.room).toBe(ticketRoom);

    const unauthorizedContext = await browser.newContext();
    contexts.push(unauthorizedContext);
    const unauthorizedPage = await unauthorizedContext.newPage();
    const unauthorizedMonitor = monitorAuxiliaryPage(unauthorizedPage);
    auxiliaryDiagnostics.push(unauthorizedMonitor.diagnostics);
    const trackPath = `/api/queues/entries/${entryId}/track`;
    unauthorizedMonitor.expectResponse('GET', trackPath, 403);
    testInfo.annotations.push({
      type: 'expected-http-status',
      description: `GET ${trackPath} 403`,
    });

    await login(unauthorizedPage, 'customer6@queueless.com');
    const deniedTrackingResponse = unauthorizedPage.waitForResponse(
      (response) => new URL(response.url()).pathname === trackPath
    );
    await unauthorizedPage.goto(ticketUrl, { waitUntil: 'commit' });
    unauthorizedSocket = observeSocketEvents(unauthorizedPage, { capturePolling: true });
    expect((await deniedTrackingResponse).status()).toBe(403);
    await expect(unauthorizedPage.getByText('Ticket Not Found')).toBeVisible();
    const deniedRoomJoin = await unauthorizedSocket.waitFor(
      'room_error',
      (data) => data?.room === ticketRoom
    );
    expect(deniedRoomJoin.message).toMatch(/not authorized/i);

    const staffContext = await browser.newContext();
    contexts.push(staffContext);
    const staffPage = await staffContext.newPage();
    const staffMonitor = monitorAuxiliaryPage(staffPage);
    auxiliaryDiagnostics.push(staffMonitor.diagnostics);
    await login(staffPage, 'staff@acme.test');
    await expect(staffPage).toHaveURL(/\/staff\/dashboard/);
    await expect(staffPage.getByText(/Counter & Staff Operational Console/i)).toBeVisible();
    await staffPage.locator('select').filter({
      has: staffPage.locator('option', { hasText: 'Counter A' }),
    }).selectOption({ label: 'Counter A' });
    await staffPage.getByRole('button', { name: 'ACTIVE', exact: true }).click();
    await expect(staffPage.locator('button:has-text("Call Next")')).toBeEnabled({ timeout: 20_000 });
    await expect(staffPage.getByText('Customer Five')).toBeVisible({ timeout: 20_000 });

    await staffPage.click('button:has-text("Call Next")');
    const calledEvent = await customerSocket.waitFor(
      'ticket:called',
      (data) => String(data?.entry?._id) === entryId
    );
    expect(calledEvent.entry.status).toBe('CALLED');
    expect(calledEvent.counter.counterNumber).toBe('Counter A');
    await expect(staffPage.getByText(/Called .*Customer Five/)).toBeVisible();
    await expect(page.getByText('Proceed to Counter Now!')).toBeVisible();
    expect(page.url()).toBe(ticketUrl);
    expect(customerDocumentLoadCount).toBe(ticketDocumentLoadCount);

    await staffPage.click('button:has-text("Start Service")');
    const inServiceEvent = await customerSocket.waitFor(
      'ticket:updated',
      (data) => String(data?.entry?._id) === entryId && data?.entry?.status === 'IN_SERVICE'
    );
    expect(inServiceEvent.entry.status).toBe('IN_SERVICE');
    await expect(staffPage.getByText('Service started!')).toBeVisible();
    await expect(page.getByText('Currently Being Served')).toBeVisible();
    expect(page.url()).toBe(ticketUrl);
    expect(customerDocumentLoadCount).toBe(ticketDocumentLoadCount);

    await staffPage.click('button:has-text("Complete")');
    const completedEvent = await customerSocket.waitFor(
      'ticket:updated',
      (data) => String(data?.entry?._id) === entryId && data?.entry?.status === 'COMPLETED'
    );
    expect(completedEvent.entry.status).toBe('COMPLETED');
    await expect(staffPage.getByText('Service completed!')).toBeVisible();
    await expect(page.getByText('Service Complete', { exact: true })).toBeVisible();
    expect(page.url()).toBe(ticketUrl);
    expect(customerDocumentLoadCount).toBe(ticketDocumentLoadCount);

    expect(
      unauthorizedSocket.events.filter((event) => (
        ['ticket:called', 'ticket:updated'].includes(event.name)
        && String(event.data?.entry?._id) === entryId
      ))
    ).toEqual([]);
    expect([unauthorizedMonitor.unexpected(), staffMonitor.unexpected()]).toEqual([
      { consoleErrors: [], pageErrors: [], failedRequests: [], failedResponses: [] },
      { consoleErrors: [], pageErrors: [], failedRequests: [], failedResponses: [] },
    ]);
    expect(unauthorizedSocket.transportReadErrors).toEqual([]);
  } catch (error) {
    await testInfo.attach('realtime-socket-diagnostics', {
      body: JSON.stringify({
        customerEvents: customerSocket.events,
        customerTransportReadErrors: customerSocket.transportReadErrors,
        unauthorizedTransportReadErrors: unauthorizedSocket?.transportReadErrors || [],
        auxiliaryDiagnostics,
      }, null, 2),
      contentType: 'application/json',
    });
    throw error;
  } finally {
    await Promise.all([
      page.close(),
      ...contexts.map((context) => context.close()),
    ]);
  }
});
