const hierarchyService = require('../services/hierarchy.service');
const { ApiResponse, AppError } = require('../utils/apiResponse');
const presenceService = require('../services/presence.service');
const Service = require('../models/Service');
const { calculateEstimatedWaitTime } = require('../services/estimation.service');

const getMembershipOrganizationId = (req) =>
  req.membership?.organizationId || req.tenantId || req.user?.organizationId;

// Counters (Simplified Architecture: Organization → Counter)
const createCounter = async (req, res, next) => {
  try {
    const organizationId = getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const counter = await hierarchyService.createCounter(organizationId, req.body);
    return ApiResponse.created(res, 'Counter created successfully', counter);
  } catch (err) {
    next(err);
  }
};

const listCounters = async (req, res, next) => {
  try {
    const orgId = req.params.orgId || getMembershipOrganizationId(req);
    if (!orgId) throw new AppError('An active organization context is required.', 403);
    const counters = await hierarchyService.listCounters(orgId, { status: req.query.status });
    return ApiResponse.success(res, 200, 'Counters retrieved', counters);
  } catch (err) {
    next(err);
  }
};

const updateCounterStatus = async (req, res, next) => {
  try {
    const organizationId = req.tenantId || req.user.organizationId;
    const counter = await hierarchyService.updateCounterStatus(organizationId, req.params.counterId, req.body);
    return ApiResponse.success(res, 200, 'Counter status updated', counter);
  } catch (err) {
    next(err);
  }
};

const updateCounter = async (req, res, next) => {
  try {
    const organizationId = getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const counter = await hierarchyService.updateCounter(organizationId, req.params.counterId, req.body);
    return ApiResponse.success(res, 200, 'Counter updated successfully', counter);
  } catch (err) {
    next(err);
  }
};

const deleteCounter = async (req, res, next) => {
  try {
    const organizationId = getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const result = await hierarchyService.deleteCounter(organizationId, req.params.counterId);
    return ApiResponse.success(res, 200, 'Counter deleted successfully', result);
  } catch (err) {
    next(err);
  }
};

// Legacy department/service operations preserved for backward compatibility.
// These are no longer part of the primary operational flow but remain available
// for existing data and legacy integrations.
const listDepartmentBranches = async (req, res, next) => {
  try {
    const organizationId = getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const branchIds = req.scope && Array.isArray(req.scope.branches) ? req.scope.branches : null;
    const branches = await hierarchyService.listDepartmentBranches(organizationId, branchIds);
    return ApiResponse.success(res, 200, 'Branches retrieved', branches);
  } catch (err) {
    next(err);
  }
};

const createDepartment = async (req, res, next) => {
  try {
    const organizationId = getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const dept = await hierarchyService.createDepartment(organizationId, req.body, req.scope);
    return ApiResponse.created(res, 'Department created successfully', dept);
  } catch (err) {
    next(err);
  }
};

const listDepartments = async (req, res, next) => {
  try {
    const organizationId = req.params.orgId || getMembershipOrganizationId(req);
    if (!organizationId) throw new AppError('An active organization context is required.', 403);
    const branchIds = req.scope && Array.isArray(req.scope.branches) ? req.scope.branches : null;
    const depts = await hierarchyService.listDepartments(organizationId, req.query.branchId, branchIds);
    return ApiResponse.success(res, 200, 'Departments retrieved', depts);
  } catch (err) {
    next(err);
  }
};

const createService = async (req, res, next) => {
  try {
    const service = await hierarchyService.createService(req.tenantId || req.user.organizationId, req.body);
    return ApiResponse.created(res, 'Service created successfully', service);
  } catch (err) {
    next(err);
  }
};

const updateServiceAppointmentSettings = async (req, res, next) => {
  try {
    const service = await hierarchyService.updateServiceAppointmentSettings(
      req.tenantId || req.user.organizationId,
      req.params.serviceId,
      req.body
    );
    return ApiResponse.success(res, 200, 'Appointment settings updated', service);
  } catch (err) {
    next(err);
  }
};

const listServices = async (req, res, next) => {
  try {
    const orgId = req.params.orgId || req.user?.organizationId;
    const services = await hierarchyService.listServices(orgId, req.query);
    return ApiResponse.success(res, 200, 'Services retrieved', services);
  } catch (err) {
    next(err);
  }
};

const Counter = require('../models/Counter');
const Queue = require('../models/Queue');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');

const getCounterLiveStats = async (req, res, next) => {
  try {
    const { counterId } = req.params;
    const counter = await Counter.findById(counterId)
      .populate('organizationId', 'name slug')
      .lean();

    if (!counter) {
      return ApiResponse.error(res, 404, 'Counter not found');
    }

    const todayStr = new Date().toISOString().split('T')[0];

    const queue = await Queue.findOne({ counterId, date: todayStr }).lean();
    const waitingCount = await QueueEntry.countDocuments({
      counterId,
      date: todayStr,
      status: QUEUE_ENTRY_STATUS.WAITING,
    });

    const estimation = await calculateEstimatedWaitTimeForCounter(counterId, waitingCount);

    return ApiResponse.success(res, 200, 'Counter live stats retrieved', {
      counterId: counter._id,
      name: counter.name || counter.counterNumber || 'Counter',
      category: counter.category || 'General',
      description: counter.description,
      organizationName: counter.organizationId?.name,
      organizationSlug: counter.organizationId?.slug,
      status: counter.status,
      currentStaffId: counter.currentStaffId,
      currentServingEntryId: counter.currentServingEntryId,
      totalWaiting: waitingCount,
      currentTokenNumber: queue?.currentTokenNumber || null,
      lastIssuedTokenNumber: queue?.lastIssuedTokenNumber || null,
      estimatedWaitMinutes: estimation.estimatedWaitMinutes,
      queueConfiguration: counter.queueConfiguration || {},
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Estimate wait time for a counter based on its own queue entries.
 */
const calculateEstimatedWaitTimeForCounter = async (counterId, peopleAhead) => {
  if (peopleAhead <= 0) {
    return { estimatedWaitMinutes: 0, avgServiceDurationMin: 15 };
  }

  const todayStr = new Date().toISOString().split('T')[0];

  const recentCompleted = await QueueEntry.find({
    counterId,
    date: todayStr,
    status: 'COMPLETED',
    'metrics.serviceTimeSeconds': { $gt: 0 },
  })
    .sort({ serviceCompletedAt: -1 })
    .limit(10)
    .select('metrics.serviceTimeSeconds');

  let avgServiceDurationMin = 15;
  if (recentCompleted.length > 0) {
    const totalSec = recentCompleted.reduce((acc, curr) => acc + curr.metrics.serviceTimeSeconds, 0);
    avgServiceDurationMin = Math.round(totalSec / recentCompleted.length / 60) || 15;
  }

  const estimatedWaitMinutes = Math.max(1, Math.ceil(peopleAhead * avgServiceDurationMin));

  return { estimatedWaitMinutes, avgServiceDurationMin };
};

// Legacy service live stats (preserved for backward compatibility)
const getServiceLiveStats = async (req, res, next) => {
  try {
    const { serviceId } = req.params;
    const service = await Service.findById(serviceId)
      .populate('departmentId', 'name code')
      .populate('branchId', 'name code')
      .populate('organizationId', 'name slug')
      .lean();

    if (!service) {
      return ApiResponse.error(res, 404, 'Service desk not found');
    }

    const waitingCount = await presenceService.getActiveWaitingCount(serviceId);
    const viewerCount = presenceService.getViewerCount(serviceId);
    const estimation = await calculateEstimatedWaitTime(serviceId, waitingCount);
    const demandSignal = presenceService.deriveDemandSignal(waitingCount, viewerCount);

    return ApiResponse.success(res, 200, 'Service live stats retrieved', {
      serviceId: service._id,
      name: service.name,
      prefix: service.prefix,
      organizationName: service.organizationId?.name,
      organizationSlug: service.organizationId?.slug,
      departmentName: service.departmentId?.name,
      branchName: service.branchId?.name,
      totalWaiting: waitingCount,
      viewerCount,
      estimatedWaitMinutes: estimation.estimatedWaitMinutes,
      demandSignal,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listDepartmentBranches,
  createDepartment,
  listDepartments,
  createService,
  updateServiceAppointmentSettings,
  listServices,
  createCounter,
  listCounters,
  updateCounterStatus,
  updateCounter,
  deleteCounter,
  getServiceLiveStats,
  getCounterLiveStats,
};

