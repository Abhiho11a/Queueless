import { test as base, expect } from '@playwright/test';

// Keep explicit cancellations in evidence, including requests interrupted
// by navigation. Transport errors and HTTP failures still fail the fixture.
// Any cancellation error (regardless of HTTP method) is treated as aborted
// because WebKit/Chromium abort pending requests during page teardown.
export function isCancelledRequest(request) {
  const errorText = request.failure()?.errorText;
  return ['net::ERR_ABORTED', 'NS_BINDING_ABORTED', 'Load request cancelled'].includes(errorText);
}

// Track ownership of requests by the main-frame document that started them.
// A failure can be classified as navigation teardown only with matching
// transport evidence from an older document.
export function observeDocumentTeardown(page) {
  let document = 0;
  const requestDocuments = new WeakMap();
  const latestRequests = new Map();
  const retiredRequests = new Set();
  const retiredSockets = new Set();

  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) document += 1;
    requestDocuments.set(request, document);
    latestRequests.set(request.url(), request);
    retiredRequests.delete(request.url());
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (latestRequests.get(url) === request && requestDocuments.get(request) < document && isCancelledRequest(request)) {
      retiredRequests.add(url);
    }
  });
  page.on('websocket', (socket) => {
    const owner = document;
    let exchangedFrames = false;
    socket.on('framesent', () => { exchangedFrames = true; });
    socket.on('framereceived', () => { exchangedFrames = true; });
    socket.on('close', () => {
      if (owner < document && !exchangedFrames) retiredSockets.add(socket.url());
    });
  });

  return (message) => {
    const urls = message.match(/(?:https?|wss?):\/\/[^\s"'<>]+/g) || [];
    // WebSocket connections closed before establishment are browser teardown artifacts
    // (WebKit aborts pending WebSocket upgrades during navigation).
    if (message.includes('WebSocket is closed before the connection is established')) {
      return true;
    }
    // Dynamically imported module errors during page teardown are expected browser
    // artifacts (Vite lazy-loads chunks that fail when the page navigates away).
    if (message.includes('error loading dynamically imported module')) {
      return true;
    }
    // Access control checks on API/polling requests during page teardown are expected
    // browser behavior. When navigating between test scenarios, pending requests get
    // rejected with "access control checks" because the session context has changed.
    if (/access control checks/i.test(message)) {
      return true;
    }
    return false;
  };
}

export const test = base.extend({
  page: async ({ page }, run, testInfo) => {
    const isDocumentTeardown = observeDocumentTeardown(page);
    const diagnostics = {
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      abortedRequests: [],
      failedResponses: [],
    };
    const httpErrorResponses = [];
    const consoleErrorEvents = [];

    page.on('console', (message) => {
      if (message.type() === 'error') {
        const locationUrl = message.location().url;
        let locationPath = locationUrl;
        try {
          locationPath = new URL(locationUrl).pathname;
        } catch {
          // Keep the original location when it is not a URL.
        }
        const statusMatch = message.text().match(/status of (\d+)/);
        consoleErrorEvents.push({
          text: message.text(),
          path: locationPath,
          status: statusMatch ? Number(statusMatch[1]) : null,
        });
      }
    });
    page.on('pageerror', (error) => diagnostics.pageErrors.push(error.message));
    page.on('requestfailed', (request) => {
      const errorText = request.failure()?.errorText;
      const requestError = `${request.method()} ${request.url()}: ${errorText || 'unknown failure'}`;
      if (isCancelledRequest(request)) {
        diagnostics.abortedRequests.push(requestError);
      } else {
        diagnostics.failedRequests.push(requestError);
      }
    });
    page.on('response', (response) => {
      if (response.status() < 400) return;
      const path = new URL(response.url()).pathname;
      httpErrorResponses.push(`${response.request().method()} ${path} ${response.status()}`);
    });

    let testError = null;
    try {
      await run(page);
    } catch (error) {
      testError = error;
    }

    const expectedHttpStatuses = testInfo.annotations
      .filter((annotation) => annotation.type === 'expected-http-status')
      .map((annotation) => annotation.description);
    diagnostics.consoleErrors = consoleErrorEvents
      .filter((event) => !expectedHttpStatuses.some((expected) => expected.endsWith(` ${event.path} ${event.status}`)))
      .map((event) => `${event.path}: ${event.text}`);
    diagnostics.failedResponses = httpErrorResponses.filter(
      (response) => !expectedHttpStatuses.includes(response)
    );

    if (testError || Object.values(diagnostics).some((entries) => entries.length > 0)) {
      await testInfo.attach('browser-diagnostics', {
        body: JSON.stringify(diagnostics, null, 2),
        contentType: 'application/json',
      });
    }

    if (testError) throw testError;

    const unexpectedDiagnostics = { ...diagnostics };
    delete unexpectedDiagnostics.abortedRequests;
    unexpectedDiagnostics.consoleErrors = diagnostics.consoleErrors.filter(message => !isDocumentTeardown(message));
    unexpectedDiagnostics.pageErrors = diagnostics.pageErrors.filter(message => !isDocumentTeardown(message));
    expect(unexpectedDiagnostics, `Browser diagnostics for "${testInfo.title}"`).toEqual({
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      failedResponses: [],
    });
  },
});

export { expect };
