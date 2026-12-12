const test = require('node:test');
const assert = require('node:assert/strict');
const Service = require('../src/models/Service');
const presenceService = require('../src/services/presence.service');

test('Presence Service - In-memory presence operations', async (t) => {
  const fakeServiceId = '6aca496f90108f117906f568';
  const socket1 = 'socket_alpha';
  const socket2 = 'socket_beta';

  // Stub Service.findById for fast in-memory unit testing
  Service.findById = () => ({
    select: () => ({
      lean: async () => ({
        _id: fakeServiceId,
        name: 'Diagnostics & Repair Desk',
        status: 'ACTIVE',
      }),
    }),
  });


  await t.test('Registers viewers and tracks counts accurately', async () => {
    const res1 = await presenceService.registerViewer(fakeServiceId, socket1, { tabId: 'tab_1' });
    assert.equal(res1.success, true);
    assert.equal(presenceService.getViewerCount(fakeServiceId), 1);

    const res2 = await presenceService.registerViewer(fakeServiceId, socket2, { tabId: 'tab_2' });
    assert.equal(res2.success, true);
    assert.equal(presenceService.getViewerCount(fakeServiceId), 2);
  });

  await t.test('Heartbeat updates lastHeartbeat timestamp', () => {
    const recorded = presenceService.recordHeartbeat(fakeServiceId, socket1);
    assert.equal(recorded, true);

    const unrecorded = presenceService.recordHeartbeat(fakeServiceId, 'non_existent_socket');
    assert.equal(unrecorded, false);
  });

  await t.test('Derives demand signal correctly based on real waiting and viewing numbers', () => {
    // Low activity
    const low = presenceService.deriveDemandSignal(0, 1);
    assert.equal(low.level, 'LOW');

    // Moderate activity
    const moderate = presenceService.deriveDemandSignal(3, 4);
    assert.equal(moderate.level, 'NORMAL');

    // High demand
    const high = presenceService.deriveDemandSignal(8, 12);
    assert.equal(high.level, 'HIGH');
  });

  await t.test('Explicit removal decrements count', () => {
    const countAfterRemove = presenceService.removeViewer(fakeServiceId, socket1);
    assert.equal(countAfterRemove, 1);
    assert.equal(presenceService.getViewerCount(fakeServiceId), 1);
  });

  await t.test('Disconnect cleanup removes socket from all services', () => {
    const affected = presenceService.handleDisconnect(socket2);
    assert.equal(affected.length, 1);
    assert.equal(affected[0].serviceId, fakeServiceId);
    assert.equal(affected[0].viewerCount, 0);
    assert.equal(presenceService.getViewerCount(fakeServiceId), 0);
  });

  await t.test('Stale cleaner detects and purges inactive sockets', async () => {
    await presenceService.registerViewer(fakeServiceId, 'socket_stale');
    assert.equal(presenceService.getViewerCount(fakeServiceId), 1);

    // Run stale purge with 0ms max idle threshold
    const purged = presenceService.cleanStaleViewers(-1);
    assert.equal(purged.length, 1);
    assert.equal(purged[0].viewerCount, 0);
    assert.equal(presenceService.getViewerCount(fakeServiceId), 0);
  });
});
