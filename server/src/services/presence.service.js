const mongoose = require('mongoose');
const Service = require('../models/Service');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
const { getOperationalDateStr, getBranchTimeZone } = require('../utils/operationalTime');

/**
 * Ephemeral Real-Time Presence Store
 * 
 * Tracks viewer sessions per service in-memory (never in MongoDB).
 * servicePresence: Map<serviceId, Map<socketId, { joinedAt: number, lastHeartbeat: number, tabId?: string }>>
 * socketServices: Map<socketId, Set<serviceId>>
 */
const servicePresence = new Map();
const socketServices = new Map();

// Configuration
const STALE_TIMEOUT_MS = 35000; // 35 seconds without heartbeat = stale
const CLEANUP_INTERVAL_MS = 10000; // Run cleanup sweep every 10 seconds

/**
 * Validates whether serviceId is a valid ObjectId and exists in DB
 */
const validateService = async (serviceId) => {
  if (!serviceId || !mongoose.Types.ObjectId.isValid(serviceId)) {
    return null;
  }
  return await Service.findById(serviceId).select('_id organizationId branchId name status').lean();
};

/**
 * Registers a viewer socket for a service
 */
const registerViewer = async (serviceId, socketId, metadata = {}) => {
  const service = await validateService(serviceId);
  if (!service) {
    return { success: false, error: 'Service not found or invalid' };
  }

  const sId = serviceId.toString();
  const now = Date.now();

  // 1. Add to service viewers map
  if (!servicePresence.has(sId)) {
    servicePresence.set(sId, new Map());
  }
  const viewersMap = servicePresence.get(sId);
  viewersMap.set(socketId, {
    joinedAt: now,
    lastHeartbeat: now,
    tabId: metadata.tabId || null,
  });

  // Dedupe by tabId: a tab reconnecting under a new socket id must not inflate
  // the viewer count (L-03). Evict any previous entry for this tab in this
  // service so each tab is counted at most once per service.
  if (metadata.tabId) {
    for (const [existingSocketId, viewer] of viewersMap.entries()) {
      if (viewer.tabId === metadata.tabId && existingSocketId !== socketId) {
        viewersMap.delete(existingSocketId);
        if (socketServices.has(existingSocketId)) {
          const set = socketServices.get(existingSocketId);
          set.delete(sId);
          if (set.size === 0) socketServices.delete(existingSocketId);
        }
      }
    }
  }

  // 2. Track service in socket index
  if (!socketServices.has(socketId)) {
    socketServices.set(socketId, new Set());
  }
  socketServices.get(socketId).add(sId);

  const viewerCount = viewersMap.size;
  return {
    success: true,
    service,
    viewerCount,
  };
};

/**
 * Removes a viewer socket from a service
 */
const removeViewer = (serviceId, socketId) => {
  const sId = serviceId.toString();
  let viewerCount = 0;

  if (servicePresence.has(sId)) {
    const viewersMap = servicePresence.get(sId);
    viewersMap.delete(socketId);
    viewerCount = viewersMap.size;
    if (viewersMap.size === 0) {
      servicePresence.delete(sId);
    }
  }

  if (socketServices.has(socketId)) {
    const servicesSet = socketServices.get(socketId);
    servicesSet.delete(sId);
    if (servicesSet.size === 0) {
      socketServices.delete(socketId);
    }
  }

  return viewerCount;
};

/**
 * Handles socket disconnection: cleans up all services this socket was viewing
 * Returns array of { serviceId, viewerCount } for all affected services
 */
const handleDisconnect = (socketId) => {
  const affected = [];
  const servicesSet = socketServices.get(socketId);

  if (servicesSet) {
    for (const sId of servicesSet) {
      if (servicePresence.has(sId)) {
        const viewersMap = servicePresence.get(sId);
        viewersMap.delete(socketId);
        const newCount = viewersMap.size;
        if (newCount === 0) {
          servicePresence.delete(sId);
        }
        affected.push({ serviceId: sId, viewerCount: newCount });
      }
    }
    socketServices.delete(socketId);
  }

  return affected;
};

/**
 * Records heartbeat from a viewer socket to prevent stale timeout
 */
const recordHeartbeat = (serviceId, socketId) => {
  const sId = serviceId.toString();
  if (servicePresence.has(sId)) {
    const viewersMap = servicePresence.get(sId);
    const viewer = viewersMap.get(socketId);
    if (viewer) {
      viewer.lastHeartbeat = Date.now();
      return true;
    }
  }
  return false;
};

/**
 * Sweeps and purges stale viewer presence records
 * Returns array of { serviceId, viewerCount } for affected services
 */
const cleanStaleViewers = (maxIdleMs = STALE_TIMEOUT_MS) => {
  const now = Date.now();
  const affected = [];

  for (const [sId, viewersMap] of servicePresence.entries()) {
    let countChanged = false;

    for (const [socketId, viewer] of viewersMap.entries()) {
      if (now - viewer.lastHeartbeat > maxIdleMs) {
        viewersMap.delete(socketId);
        countChanged = true;

        if (socketServices.has(socketId)) {
          const set = socketServices.get(socketId);
          set.delete(sId);
          if (set.size === 0) {
            socketServices.delete(socketId);
          }
        }
      }
    }

    if (countChanged) {
      const newCount = viewersMap.size;
      if (newCount === 0) {
        servicePresence.delete(sId);
      }
      affected.push({ serviceId: sId, viewerCount: newCount });
    }
  }

  return affected;
};

/**
 * Gets the current ephemeral viewer count for a service
 */
const getViewerCount = (serviceId) => {
  const sId = serviceId.toString();
  return servicePresence.get(sId)?.size || 0;
};

/**
 * Calculates real-time active waiting count from QueueEntry records
 * Only counts active WAITING tickets for today (excluding completed, cancelled, skipped, no_show)
 */
const getActiveWaitingCount = async (serviceId) => {
  const service = await Service.findById(serviceId).select('branchId').lean();
  const todayStr = getOperationalDateStr(await getBranchTimeZone(service ? service.branchId : null));
  return await QueueEntry.countDocuments({
    serviceId,
    date: todayStr,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });
};

/**
 * Derives dynamic demand activity signal
 * Combines real active waiting count and real active viewer presence
 */
const deriveDemandSignal = (waitingCount, viewerCount) => {
  if (waitingCount >= 8 || viewerCount >= 10 || (waitingCount >= 4 && viewerCount >= 6)) {
    return {
      level: 'HIGH',
      label: 'High Demand',
      description: 'Elevated viewer traffic & active queue demand',
      badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
      dotClass: 'bg-amber-400 animate-ping',
    };
  }

  if (waitingCount >= 2 || viewerCount >= 3) {
    return {
      level: 'NORMAL',
      label: 'Moderate Activity',
      description: 'Steady demand and typical wait expectations',
      badgeClass: 'bg-brand-500/10 text-brand-400 border-brand-500/20',
      dotClass: 'bg-brand-400',
    };
  }

  return {
    level: 'LOW',
    label: 'Low Activity',
    description: 'Minimal wait times and immediate availability',
    badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    dotClass: 'bg-emerald-400',
  };
};

module.exports = {
  validateService,
  registerViewer,
  removeViewer,
  handleDisconnect,
  recordHeartbeat,
  cleanStaleViewers,
  getViewerCount,
  getActiveWaitingCount,
  deriveDemandSignal,
  STALE_TIMEOUT_MS,
  CLEANUP_INTERVAL_MS,
};
