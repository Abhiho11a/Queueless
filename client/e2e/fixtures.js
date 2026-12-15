import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, run, testInfo) => {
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
      const requestUrl = new URL(request.url());
      const isSocketIoPolling = requestUrl.pathname.endsWith('/socket.io/') &&
        requestUrl.searchParams.get('transport') === 'polling';
      const knownBrowserCancellation = (
        (testInfo.project.name === 'firefox' && errorText === 'NS_BINDING_ABORTED') ||
        (testInfo.project.name === 'webkit' && errorText === 'Load request cancelled')
      );
      const cancelledRead = request.method() === 'GET' && knownBrowserCancellation;
      const cancelledSocketWrite = request.method() === 'POST' &&
        isSocketIoPolling &&
        knownBrowserCancellation;
      if (errorText === 'net::ERR_ABORTED' || cancelledRead || cancelledSocketWrite) {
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
    expect(unexpectedDiagnostics, `Browser diagnostics for "${testInfo.title}"`).toEqual({
      consoleErrors: [],
      pageErrors: [],
      failedRequests: [],
      failedResponses: [],
    });
  },
});

export { expect };
