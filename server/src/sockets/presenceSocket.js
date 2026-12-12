const presenceService = require('../services/presence.service');

let cleanupIntervalId = null;

/**
 * Socket payloads are fully client-controlled. A default parameter (`= {}`)
 * only covers `undefined` — `null`, arrays, strings, or objects with hostile
 * shapes must be rejected explicitly instead of crashing the handler
 * (BUG-05). Every handler below validates shape first and never throws.
 */
const asObjectPayload = (payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  return payload;
};

const asServiceId = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const asTabId = (value) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : null;

/**
 * Initializes Presence Socket Events and Stale Viewer Purge Interval
 * @param {import('socket.io').Server} io
 */
const initPresenceSocket = (io) => {
  // Start background interval to purge stale sessions every 10 seconds
  if (!cleanupIntervalId) {
    cleanupIntervalId = setInterval(() => {
      try {
        const affected = presenceService.cleanStaleViewers();
        for (const { serviceId, viewerCount } of affected) {
          const roomName = `service:${serviceId}:viewers`;
          io.to(roomName).emit('service:viewer-count', {
            serviceId,
            viewerCount,
            timestamp: new Date().toISOString(),
          });
          console.log(`[Presence Cleanup] Stale viewer purged. Broadcasted ${viewerCount} viewers to ${roomName}`);
        }
      } catch (err) {
        console.warn('[Presence Cleanup] Error during stale check:', err.message);
      }
    }, presenceService.CLEANUP_INTERVAL_MS);
  }

  // Attach per-socket presence listeners
  io.on('connection', (socket) => {
    // ─── 1. Viewer Join Event ───────────────────────────────────────────
    socket.on('service:viewer:join', async (payload) => {
        const data = asObjectPayload(payload);
      const serviceId = data ? asServiceId(data.serviceId) : null;
      if (!serviceId) {
        socket.emit('service:viewer:error', { message: 'serviceId is required' });
        return;
      }
      const tabId = asTabId(data.tabId);

      try {
        const result = await presenceService.registerViewer(serviceId, socket.id, { tabId });
        if (!result.success) {
          socket.emit('service:viewer:error', { message: result.error || 'Failed to join service viewer room' });
          return;
        }

        const viewersRoom = `service:${serviceId}:viewers`;
        const serviceRoom = `service:${serviceId}`;

        socket.join(viewersRoom);
        socket.join(serviceRoom);
        console.log(`[Presence] Socket ${socket.id} joined viewer room for service ${serviceId} (Count: ${result.viewerCount})`);

        // Emit immediate count to the joining socket
        socket.emit('service:viewer-count', {
          serviceId,
          viewerCount: result.viewerCount,
          timestamp: new Date().toISOString(),
        });

        // Broadcast updated count to everyone in the viewers room
        socket.to(viewersRoom).emit('service:viewer-count', {
          serviceId,
          viewerCount: result.viewerCount,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error('[Presence] Error in service:viewer:join:', err.message);
        socket.emit('service:viewer:error', { message: 'Internal error joining viewer presence' });
      }
    });

    // ─── 2. Viewer Leave Event ──────────────────────────────────────────
    socket.on('service:viewer:leave', (payload) => {
      const data = asObjectPayload(payload);
      const serviceId = data ? asServiceId(data.serviceId) : null;
      if (!serviceId) return;

      try {
        const viewersRoom = `service:${serviceId}:viewers`;
        const serviceRoom = `service:${serviceId}`;
        socket.leave(viewersRoom);
        socket.leave(serviceRoom);

        const newCount = presenceService.removeViewer(serviceId, socket.id);
        console.log(`[Presence] Socket ${socket.id} explicitly left service ${serviceId} (New Count: ${newCount})`);

        // Broadcast updated count to remaining viewers
        io.to(viewersRoom).emit('service:viewer-count', {
          serviceId,
          viewerCount: newCount,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('[Presence] Error in service:viewer:leave:', err.message);
      }
    });

    // ─── 3. Viewer Heartbeat Event ──────────────────────────────────────
    socket.on('service:viewer:heartbeat', (payload) => {
      const data = asObjectPayload(payload);
      const serviceId = data ? asServiceId(data.serviceId) : null;
      if (!serviceId) return;

      try {
        presenceService.recordHeartbeat(serviceId, socket.id);
      } catch (err) {
        console.warn('[Presence] Error in service:viewer:heartbeat:', err.message);
      }
    });

    // ─── 4. Socket Disconnect Cleanup ───────────────────────────────────
    socket.on('disconnect', (reason) => {
      try {
        const affectedServices = presenceService.handleDisconnect(socket.id);
        for (const { serviceId, viewerCount } of affectedServices) {
          const viewersRoom = `service:${serviceId}:viewers`;
          io.to(viewersRoom).emit('service:viewer-count', {
            serviceId,
            viewerCount,
            timestamp: new Date().toISOString(),
          });
          console.log(`[Presence Disconnect] Socket ${socket.id} removed from service ${serviceId} (Count: ${viewerCount}, Reason: ${reason})`);
        }
      } catch (err) {
        console.warn('[Presence] Error during disconnect cleanup:', err.message);
      }
    });
  });
};

/**
 * Stops the background stale-viewer purge interval.
 *
 * The cleanup interval is a module-level process handle that keeps the Node
 * event loop alive. Tests and lifecycle owners must call this during teardown
 * so the process can exit cleanly. Calling it is idempotent.
 */
const stopPresenceCleanup = () => {
  if (cleanupIntervalId) {
    clearInterval(cleanupIntervalId);
    cleanupIntervalId = null;
  }
};

module.exports = {
  initPresenceSocket,
  stopPresenceCleanup,
};
