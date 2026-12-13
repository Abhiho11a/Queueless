const { getIO } = require('../config/socket');
const { createAndEmitNotification } = require('../services/notification.service');
const { QueueEntry } = require('../models/QueueEntry');

/**
 * Socket.IO Real-Time Event Dispatcher
 * Manages isolated room broadcasts for queues, counters, and customer tickets.
 * Also persists in-app notifications for affected users.
 *
 * Payloads are DTOs built from explicit allowlists, never raw documents:
 *  - PUBLIC room (`service:<id>`) is joinable anonymously, so it must never
 *    carry customer PII (name, phone, email, notes) — see BUG-03.
 *  - PRIVATE room (`ticket:<id>`) is limited to the ticket owner / same-org
 *    authorized staff and may carry the operational customer details.
 * The track-token hash is never included in either payload.
 */

const toPlainObject = (value) => {
  if (!value) return {};
  if (typeof value.toObject === 'function') return value.toObject();
  return value;
};

const idString = (value) => {
  if (!value) return null;
  if (typeof value === 'object' && value._id) return String(value._id);
  return String(value);
};

const toPublicCounter = (counter) => {
  const c = toPlainObject(counter);
  if (!c || !c._id) return null;
  return { _id: String(c._id), counterNumber: c.counterNumber || null };
};

const toPrivateCounter = (counter) => {
  const c = toPlainObject(counter);
  if (!c || !c._id) return null;
  return {
    _id: String(c._id),
    counterNumber: c.counterNumber || null,
    branchId: c.branchId ? idString(c.branchId) : null,
    status: c.status || null,
  };
};

/** PII-free counter state payload for public rooms. */
const toPublicCounterState = (counter) => {
  const c = toPlainObject(counter);
  if (!c || !c._id) return null;
  return {
    _id: String(c._id),
    counterNumber: c.counterNumber || null,
    status: c.status || null,
    waitingCount: typeof c.waitingCount === 'number' ? c.waitingCount : 0,
    estimatedWaitMinutes: typeof c.estimatedWaitMinutes === 'number' ? c.estimatedWaitMinutes : 0,
    currentServingToken: c.currentServingToken || null,
    isRecommended: c.isRecommended === true,
  };
};

/** Minimal, PII-free representation safe for anonymous public rooms. */
const toPublicQueueEntry = (entry) => {
  const e = toPlainObject(entry);
  if (!e || !e._id) return null;
  return {
    _id: String(e._id),
    tokenNumber: e.tokenNumber || null,
    status: e.status || null,
    sequenceNumber: e.sequenceNumber || null,
    date: e.date || null,
    entryType: e.entryType || null,
    priorityScore: e.priorityScore || 0,
    joinedAt: e.joinedAt || null,
    calledAt: e.calledAt || null,
    serviceStartedAt: e.serviceStartedAt || null,
    serviceCompletedAt: e.serviceCompletedAt || null,
    cancelledAt: e.cancelledAt || null,
    assignedCounterId: toPublicCounter(e.assignedCounterId),
  };
};

/** Operational representation for the private ticket room (owner/staff only). */
const toPrivateQueueEntry = (entry) => {
  const e = toPlainObject(entry);
  if (!e || !e._id) return null;

  const serviceRef = e.serviceId;
  const service =
    serviceRef && typeof serviceRef === 'object' && serviceRef._id
      ? { _id: String(serviceRef._id), name: serviceRef.name || null, prefix: serviceRef.prefix || null }
      : serviceRef
        ? idString(serviceRef)
        : null;

  return {
    ...toPublicQueueEntry(e),
    organizationId: e.organizationId ? idString(e.organizationId) : null,
    branchId: e.branchId ? idString(e.branchId) : null,
    serviceId: service,
    customerId: e.customerId ? idString(e.customerId) : null,
    customerName: e.customerName || null,
    customerPhone: e.customerPhone || null,
    customerEmail: e.customerEmail || null,
    notes: e.notes || null,
    appointmentId: e.appointmentId ? idString(e.appointmentId) : null,
    servedByStaffId: e.servedByStaffId ? idString(e.servedByStaffId) : null,
    metrics: e.metrics || null,
  };
};

// Queue-state payloads are aggregate counters only. Allowlist the known keys
// so no future caller can accidentally broadcast a full entry (with PII).
const QUEUE_STATE_KEYS = [
  'totalWaiting',
  'currentTokenNumber',
  'lastIssuedTokenNumber',
  'estimation',
  'lastUpdatedEntryId',
  'targetStatus',
];

const toPublicQueueState = (payload = {}) => {
  const source = toPlainObject(payload) || {};
  const sanitized = {};
  for (const key of QUEUE_STATE_KEYS) {
    if (source[key] !== undefined) sanitized[key] = source[key];
  }
  return sanitized;
};


const emitQueueStateChanged = async (serviceId, payload) => {
  try {
    const io = getIO();
    // In the counter-first architecture callers pass a counter id when no
    // service exists, so the same aggregate event must also reach the
    // counter room that assigned staff subscribe to.
    const roomId = idString(serviceId);
    const serviceRoom = `service:${roomId}`;
    const viewersRoom = `service:${roomId}:viewers`;
    const counterRoom = `counter:${roomId}`;
    const eventData = {
      serviceId: roomId,
      ...toPublicQueueState(payload),
      timestamp: new Date().toISOString(),
    };
    io.to(serviceRoom).emit('queue:state_changed', eventData);
    io.to(viewersRoom).emit('queue:state_changed', eventData);
    io.to(counterRoom).emit('queue:state_changed', eventData);

    // Notify every waiting ticket individually so logged-in customers refresh
    // their position in real time (the aggregate rooms above are staff/public).
    // Guests without an account still receive ticket:called/ticket:updated and
    // keep the existing silent polling fallback.
    if (roomId) {
      const waitingEntries = await QueueEntry.find({
        status: 'WAITING',
        $or: [{ counterId: roomId }, { serviceId: roomId }],
      }).select('_id').lean();
      for (const waiting of waitingEntries) {
        io.to(`ticket:${waiting._id}`).emit('queue:position_changed', {
          timestamp: eventData.timestamp,
        });
      }
    }

    console.log(`[Socket Broadcast] Emitted queue:state_changed to rooms: ${serviceRoom}, ${viewersRoom}, ${counterRoom}`);
  } catch (err) {
    console.warn('[Socket] Failed to emit queue:state_changed:', err.message);
  }
};

/**
 * Emit counter-specific state updates to the service room.
 * Payload is PII-free: counter id, number, status, waiting count, ETA,
 * current serving token, and recommended flag.
 */
const emitCounterStateChanged = (serviceId, counters) => {
  try {
    const io = getIO();
    const serviceRoom = `service:${serviceId}`;
    const sanitized = (Array.isArray(counters) ? counters : [counters])
      .map((c) => toPublicCounterState(c))
      .filter(Boolean);
    io.to(serviceRoom).emit('queue:counter_state_changed', {
      serviceId: idString(serviceId),
      counters: sanitized,
      timestamp: new Date().toISOString(),
    });
    console.log(`[Socket Broadcast] Emitted queue:counter_state_changed to ${serviceRoom}`);
  } catch (err) {
    console.warn('[Socket] Failed to emit queue:counter_state_changed:', err.message);
  }
};


const emitTokenCalled = async (serviceId, entryPayload, counterPayload) => {
  try {
    const io = getIO();

    // 1. Broadcast to service room (staff displays, public boards):
    //    public DTO only — never customer PII to anonymous viewers (BUG-03).
    // Counter-first flows pass a counter id, so mirror the public event into
    // the counter room joined by assigned staff.
    const roomId = idString(serviceId);
    const serviceRoom = `service:${roomId}`;
    const counterRoom = `counter:${roomId}`;
    const calledPayload = {
      serviceId: roomId,
      entry: toPublicQueueEntry(entryPayload),
      counter: toPublicCounter(counterPayload),
      timestamp: new Date().toISOString(),
    };
    io.to(serviceRoom).emit('queue:token_called', calledPayload);
    io.to(counterRoom).emit('queue:token_called', calledPayload);

    // 2. Broadcast directly to customer ticket private room
    if (entryPayload && entryPayload._id) {
      const ticketRoom = `ticket:${entryPayload._id}`;
      io.to(ticketRoom).emit('ticket:called', {
        entry: toPrivateQueueEntry(entryPayload),
        counter: toPrivateCounter(counterPayload),
        timestamp: new Date().toISOString(),
      });

      // 3. Persist notification + emit to user's personal room
      const targetUserId = entryPayload.customerId || entryPayload.userId;
      if (targetUserId) {
        const counterName = counterPayload?.counterNumber || counterPayload?.name || 'the counter';
        await createAndEmitNotification(
          {
            userId: targetUserId,
            type: 'TICKET_CALLED',
            title: `Token ${entryPayload.tokenNumber} – Please Proceed`,
            message: `Your token ${entryPayload.tokenNumber} is being called. Please proceed to ${counterName}.`,
            metadata: {
              queueEntryId: entryPayload._id,
              serviceId,
              tokenNumber: entryPayload.tokenNumber,
              counterName,
            },
          },
          io
        );
      }
    }

    console.log(`[Socket Broadcast] Emitted token_called for ticket ${entryPayload?.tokenNumber}`);
  } catch (err) {
    console.warn('[Socket] Failed to emit queue:token_called:', err.message);
  }
};

const emitTicketUpdated = async (entryId, entryPayload) => {
  try {
    const io = getIO();
    const ticketRoom = `ticket:${entryId}`;
    io.to(ticketRoom).emit('ticket:updated', {
      entry: toPrivateQueueEntry(entryPayload),
      timestamp: new Date().toISOString(),
    });

    // Public ticket updates follow the entry's service when present, otherwise
    // its counter (counter-first architecture). Mirror into the counter room
    // so assigned staff receive live updates without polling.
    const publicRoomId = idString(
      entryPayload?.serviceId ||
      entryPayload?.counterId ||
      entryPayload?.assignedCounterId
    );
    if (publicRoomId) {
      const ticketUpdatePayload = {
        entryId,
        entry: toPublicQueueEntry(entryPayload),
        timestamp: new Date().toISOString(),
      };
      io.to(`service:${publicRoomId}`).emit('queue:ticket_updated', ticketUpdatePayload);
      io.to(`counter:${publicRoomId}`).emit('queue:ticket_updated', ticketUpdatePayload);
    }

    // Persist notifications for terminal status changes
    const targetUserId = entryPayload?.customerId || entryPayload?.userId;
    if (targetUserId) {
      const { status, tokenNumber, serviceId } = entryPayload;
      let notifData = null;

      if (status === 'COMPLETED') {
        notifData = {
          type: 'TICKET_COMPLETED',
          title: 'Service Completed',
          message: `Thank you! Your token ${tokenNumber} has been successfully served.`,
        };
      } else if (status === 'SKIPPED') {
        notifData = {
          type: 'TICKET_SKIPPED',
          title: 'Token Skipped',
          message: `Your token ${tokenNumber} was skipped. Please check in at the counter again if needed.`,
        };
      } else if (status === 'NO_SHOW') {
        notifData = {
          type: 'TICKET_NO_SHOW',
          title: 'Marked as No-Show',
          message: `Token ${tokenNumber} was marked as a no-show. Please rejoin the queue if you are still present.`,
        };
      }

      if (notifData) {
        await createAndEmitNotification(
          {
            userId: targetUserId,
            ...notifData,
            metadata: {
              queueEntryId: entryId,
              serviceId,
              tokenNumber,
            },
          },
          io
        );
      }
    }

    console.log(`[Socket Broadcast] Emitted ticket:updated for ${entryId} (${entryPayload?.status})`);
  } catch (err) {
    console.warn('[Socket] Failed to emit ticket:updated:', err.message);
  }
};

/**
 * Emit a queue-position update to a specific customer.
 * Called when queue state changes so customers know how many are ahead.
 */
const emitQueuePosition = async (entryId, userId, position, serviceId, tokenNumber) => {
  try {
    const io = getIO();

    // Emit to their private ticket room
    const ticketRoom = `ticket:${entryId}`;
    io.to(ticketRoom).emit('ticket:position_update', {
      entryId,
      position,
      timestamp: new Date().toISOString(),
    });

    // Only persist a notification for significant position milestones
    const milestones = [10, 5, 3, 1];
    if (userId && milestones.includes(position)) {
      await createAndEmitNotification(
        {
          userId,
          type: 'QUEUE_POSITION',
          title: position === 1 ? 'You\'re Next!' : `${position} Ahead of You`,
          message:
            position === 1
              ? `Token ${tokenNumber} – you are next in line! Get ready.`
              : `${position} ${position === 1 ? 'person is' : 'people are'} ahead of your token ${tokenNumber}.`,
          metadata: {
            queueEntryId: entryId,
            serviceId,
            tokenNumber,
            position,
          },
        },
        io
      );
    }
  } catch (err) {
    console.warn('[Socket] Failed to emit queue position update:', err.message);
  }
};

module.exports = {
  emitQueueStateChanged,
  emitCounterStateChanged,
  emitTokenCalled,
  emitTicketUpdated,
  emitQueuePosition,
  toPublicQueueEntry,
  toPrivateQueueEntry,
  toPublicCounter,
  toPrivateCounter,
  toPublicQueueState,
  toPublicCounterState,
};
