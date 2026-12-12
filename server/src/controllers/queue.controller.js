const queueService = require('../services/queue.service');
const { ApiResponse } = require('../utils/apiResponse');

// Resolve the effective organizationId for an authenticated staff/admin request.
// Membership (Phase 2.2) is authoritative when present; otherwise fall back to
// the legacy User.organizationId during the compatibility window.
const resolveOrgId = (req) => {
  if (req.membership && req.membership.organizationId) {
    return req.membership.organizationId.toString();
  }
  return req.user?.organizationId || null;
};

/**
 * POST /api/queues/join
 * Customer joins virtual queue for a service
 */
const joinQueue = async (req, res, next) => {
  try {
    const { serviceId, counterId, organizationId, customerName, customerPhone, customerEmail, notes } = req.body;
    const customerId = req.user ? req.user.id : null;

    const result = await queueService.joinQueue({
      serviceId,
      counterId,
      organizationId,
      customerId,
      customerName,
      customerPhone,
      customerEmail,
      notes,
    });

    return ApiResponse.created(res, 'Virtual ticket issued successfully', result);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/queues/call-next
 * Staff counter calls next ticket
 */
const callNext = async (req, res, next) => {
  try {
    const { counterId } = req.body;
    const organizationId = resolveOrgId(req);
    const result = await queueService.callNext({
      counterId,
      staffId: req.user.id,
      organizationId,
      scope: req.scope || null,
      assignedBranchId: req.user?.assignedBranchId || null,
      force: req.body?.force === true,
      isPlatformAdmin: Boolean(req.scope?.platform),
    });

    if (!result.entry) {
      return ApiResponse.success(res, 200, 'No customers currently waiting in queue', { entry: null });
    }

    return ApiResponse.success(res, 200, 'Customer called to counter', result);
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/queues/entries/:entryId/status
 * Staff updates ticket state (IN_SERVICE, COMPLETED, SKIPPED, NO_SHOW)
 */
const updateStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const entry = await queueService.updateEntryStatus(req.params.entryId, status, {
      staffId: req.user.id,
      organizationId: resolveOrgId(req),
      scope: req.scope || null,
      assignedBranchId: req.user?.assignedBranchId || null,
      isPlatformAdmin: Boolean(req.scope?.platform),
    });

    return ApiResponse.success(res, 200, `Ticket status updated to ${status}`, entry);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/queues/entries/:entryId/track
 * Customer tracks live ticket status
 */
const trackEntry = async (req, res, next) => {
  try {
    const viewer = req.user
      ? { userId: req.user.id, role: req.user.role, organizationId: req.user.organizationId }
      : { trackToken: req.query.token };
    const result = await queueService.trackEntryStatus(req.params.entryId, viewer);
    return ApiResponse.success(res, 200, 'Queue ticket tracking info', result);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/queues/waiting
 * Staff lists waiting tickets for their counter services
 */
const listWaiting = async (req, res, next) => {
  try {
    const serviceIds = req.query.serviceIds ? req.query.serviceIds.split(',') : null;
    const entries = await queueService.listWaitingEntries(resolveOrgId(req), serviceIds, {
      isPlatformAdmin: Boolean(req.scope?.platform),
    });
    return ApiResponse.success(res, 200, 'Waiting queue entries retrieved', entries);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/queues/entries/:entryId/recall
 * Staff recalls ticket with audio alert trigger
 */
const recall = async (req, res, next) => {
  try {
    const entry = await queueService.recallEntry(req.params.entryId, {
      organizationId: resolveOrgId(req),
      scope: req.scope || null,
      assignedBranchId: req.user?.assignedBranchId || null,
      isPlatformAdmin: Boolean(req.scope?.platform),
    });
    return ApiResponse.success(res, 200, 'Ticket recalled successfully', entry);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/queues/entries/:entryId/complete
 * Customer confirms their own ticket is completed
 */
const completeTicket = async (req, res, next) => {
  try {
    const actor = {
      userId: req.user?.id || null,
      role: req.user?.role || null,
      organizationId: req.user?.organizationId || null,
      trackToken: req.body?.trackToken || req.headers['x-track-token'] || req.query?.token || null,
    };
    const entry = await queueService.completeEntryByCustomer(req.params.entryId, actor);
    return ApiResponse.success(res, 200, 'Queue ticket marked as completed', entry);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/queues/entries/:entryId/cancel
 * Customer cancels active queue ticket
 */
const cancelTicket = async (req, res, next) => {
  try {
    const actor = {
      userId: req.user?.id || null,
      role: req.user?.role || null,
      organizationId: req.user?.organizationId || null,
      trackToken: req.body?.trackToken || req.headers['x-track-token'] || req.query?.token || null,
    };
    const entry = await queueService.cancelEntry(req.params.entryId, actor);
    return ApiResponse.success(res, 200, 'Queue ticket cancelled', entry);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/queues/my-history
 * Staff-scoped processing history.
 */
const myHistory = async (req, res, next) => {
  try {
    const history = await queueService.listMyHistory({
      staffId: req.user.id,
      organizationId: resolveOrgId(req),
      scope: req.scope || null,
      isPlatformAdmin: Boolean(req.scope?.platform),
    });
    return ApiResponse.success(res, 200, 'My processing history retrieved', history);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  joinQueue,
  callNext,
  updateStatus,
  trackEntry,
  listWaiting,
  recall,
  cancelTicket,
  completeTicket,
  myHistory,
};
