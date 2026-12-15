const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const Department = require('../models/Department');
const Service = require('../models/Service');
const Branch = require('../models/Branch');
const User = require('../models/User');
const OrganizationMembership = require('../models/OrganizationMembership');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
const { AppError } = require('../utils/apiResponse');
const { getOperationalDateStr, normalizeTimeZone } = require('../utils/operationalTime');
const { withTransaction } = require('../utils/transaction');

// Ensure QueueEntry model is properly registered with Mongoose
const QueueEntryModel = mongoose.model('QueueEntry');

// ─── Legacy Department Operations (preserved for backward compatibility) ───

const listDepartmentBranches = async (organizationId, branchIds = null) => {
  const query = { organizationId };
  if (Array.isArray(branchIds)) query._id = { $in: branchIds };
  return Branch.find(query).select('_id name code').sort({ name: 1 }).lean();
};

const createDepartment = async (organizationId, data, scope = null) => {
  if (scope && !scope.orgWide && !(scope.branches || []).includes(String(data.branchId))) {
    throw new AppError('You do not have access to this branch', 403);
  }

  const branch = await Branch.findOne({ _id: data.branchId, organizationId });
  if (!branch) {
    throw new AppError('Branch not found in your organization', 404);
  }

  const existing = await Department.findOne({
    branchId: data.branchId,
    code: data.code.toUpperCase(),
  });
  if (existing) {
    throw new AppError(`Department code '${data.code}' already exists in this branch`, 409);
  }

  return await Department.create({
    ...data,
    organizationId,
    code: data.code.toUpperCase(),
  });
};

const listDepartments = async (organizationId, branchId, branchIds = null) => {
  const query = { organizationId };
  if (Array.isArray(branchIds)) {
    if (branchId && !branchIds.includes(String(branchId))) return [];
    query.branchId = branchId || { $in: branchIds };
  } else if (branchId) {
    query.branchId = branchId;
  }
  return await Department.find(query).sort({ createdAt: 1 });
};

// ─── Legacy Service Operations (preserved for backward compatibility) ───

const createService = async (organizationId, data) => {
  const department = await Department.findOne({ _id: data.departmentId, organizationId });
  if (!department) {
    throw new AppError('Department not found in your organization', 404);
  }
  const branch = await Branch.findOne({ _id: data.branchId, organizationId });
  if (!branch || String(department.branchId) !== String(branch._id)) {
    throw new AppError('Service branch and department must belong to the same organization branch.', 400);
  }

  const existingPrefix = await Service.findOne({
    branchId: data.branchId,
    prefix: data.prefix.toUpperCase(),
  });
  if (existingPrefix) {
    throw new AppError(`Token prefix '${data.prefix}' is already in use for another service in this branch`, 409);
  }

  return await Service.create({
    ...data,
    organizationId,
    prefix: data.prefix.toUpperCase(),
  });
};

const Queue = require('../models/Queue');

const listServices = async (organizationId, { branchId, departmentId } = {}) => {
  const query = { organizationId, status: 'ACTIVE' };
  if (branchId) query.branchId = branchId;
  if (departmentId) query.departmentId = departmentId;

  const services = await Service.find(query)
    .populate('departmentId', 'name code')
    .populate('branchId', 'name address timezone')
    .sort({ name: 1 })
    .lean();

  const operationalDates = [...new Set(services.map((s) => getOperationalDateStr(normalizeTimeZone(s.branchId && s.branchId.timezone))))];
  const serviceIds = services.map((s) => s._id);
  const queues = await Queue.find({
    serviceId: { $in: serviceIds },
    date: operationalDates.length === 1 ? operationalDates[0] : { $in: operationalDates },
  }).lean();
  const queueMap = new Map(queues.map((q) => [q.serviceId.toString(), q]));

  return services.map((s) => {
    const q = queueMap.get(s._id.toString());
    const totalWaiting = q?.totalWaiting || 0;
    const estimatedWaitMinutes = totalWaiting > 0 ? Math.max(1, totalWaiting * s.estimatedDurationMin) : 0;
    return {
      ...s,
      liveQueue: {
        status: q?.status || 'OPEN',
        currentTokenNumber: q?.currentTokenNumber || null,
        lastIssuedTokenNumber: q?.lastIssuedTokenNumber || null,
        totalWaiting,
        estimatedWaitMinutes,
      },
    };
  });
};

const updateServiceAppointmentSettings = async (organizationId, serviceId, updates) => {
  const allowedFields = [
    'allowAppointments',
    'estimatedDurationMin',
    'bufferTimeMin',
    'slotCapacity',
    'minBookingLeadTimeMin',
    'cancellationCutoffMin',
    'isAppointmentOnly',
  ];
  const changes = Object.fromEntries(
    Object.entries(updates).filter(([field]) => allowedFields.includes(field))
  );
  const service = await Service.findOneAndUpdate(
    { _id: serviceId, organizationId },
    { $set: changes },
    { new: true, runValidators: true }
  );
  if (!service) throw new AppError('Service not found in your organization.', 404);
  return service;
};

// ─── Counter Operations (Simplified Architecture) ─────────────────────────

/**
 * Create a counter directly owned by an organization.
 * Simplified architecture: Organization → Counter (no branch/department/service hierarchy).
 * Admin email/password enable counter management (call next, pause, etc.).
 * Counter handler account creation is transaction-safe.
 */
const normalizeQueueConfiguration = (data = {}) => {
  const source =
    data.queueConfiguration && typeof data.queueConfiguration === 'object'
      ? { ...data.queueConfiguration }
      : {};
  const aliases = ['minWaitingTime','maxQueueCapacity','estimatedServiceDuration','tokenPrefix','allowWalkIn','allowOnlineBooking'];
  for (const key of aliases) {
    if (source[key] === undefined && data[key] !== undefined) source[key] = data[key];
  }
  const out = {};
  if (source.minWaitingTime !== undefined) out.minWaitingTime = Math.max(0, Number(source.minWaitingTime) || 0);
  if (source.maxQueueCapacity !== undefined) out.maxQueueCapacity = Math.max(0, Number(source.maxQueueCapacity) || 0);
  if (source.estimatedServiceDuration !== undefined) out.estimatedServiceDuration = Math.max(1, Number(source.estimatedServiceDuration) || 15);
  if (source.tokenPrefix !== undefined) {
    const prefix = String(source.tokenPrefix).trim();
    out.tokenPrefix = prefix ? prefix.slice(0, 6) : 'Q';
  }
  if (source.allowWalkIn !== undefined) out.allowWalkIn = Boolean(source.allowWalkIn);
  if (source.allowOnlineBooking !== undefined) out.allowOnlineBooking = Boolean(source.allowOnlineBooking);
  return out;
};

const createCounter = async (organizationId, data) => {
  const { name, category, description, status, adminEmail, adminPassword } = data;

  const existing = await Counter.findOne({
    organizationId,
    name: name.trim(),
  });
  if (existing) {
    throw new AppError(`Counter '${name}' already exists in this organization`, 409);
  }

  const passwordHash = adminPassword
    ? await require('bcryptjs').hash(adminPassword, 12)
    : '';

  const queueConfiguration = normalizeQueueConfiguration(data);

  const counter = await Counter.create({
    organizationId,
    name: name.trim(),
    category: category ? category.trim() : '',
    description: description ? description.trim() : '',
    status: status || 'INACTIVE',
    adminEmail: adminEmail || '',
    adminPasswordHash: passwordHash,
    ...(Object.keys(queueConfiguration).length > 0 ? { queueConfiguration } : {}),
  });

  // If admin email/password provided, create staff account + membership + counter assignment
  if (adminEmail && adminPassword) {
    await withTransaction(async (session) => {
      // Check for duplicate email
      const existingUser = await User.findOne({ email: adminEmail.toLowerCase() });
      if (existingUser) {
        throw new AppError(`A user with email ${adminEmail} already exists`, 409);
      }

      // Create staff user account
      const staffUser = await User.create([{
        name: name.trim() + ' Handler',
        email: adminEmail.toLowerCase(),
        password: adminPassword,
        role: 'STAFF',
        organizationId,
        status: 'ACTIVE',
      }], session ? { session } : {});

      // Create organization membership
      await OrganizationMembership.create([{
        userId: staffUser[0]._id,
        organizationId,
        role: 'STAFF',
        status: 'ACTIVE',
        branchIds: [],
        serviceIds: [],
        counterIds: [counter._id],
      }], session ? { session } : {});

      // Assign staff to counter
      counter.currentStaffId = staffUser[0]._id;
      await counter.save(session ? { session } : {});
    });
  }

  return counter;
};

const listCounters = async (organizationId, { status } = {}) => {
  const query = { organizationId };
  if (status) query.status = status;
  const counters = await Counter.find(query)
    .populate('currentStaffId', 'name email')
    .sort({ name: 1 })
    .lean();

  const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
  const todayStr = new Date().toISOString().split('T')[0];
  const enriched = await Promise.all(counters.map(async (counter) => {
    const waitingCount = await QueueEntry.countDocuments({
      counterId: counter._id,
      date: todayStr,
      status: QUEUE_ENTRY_STATUS.WAITING,
    });
    const servingEntry = await QueueEntry.findOne({
      counterId: counter._id,
      date: todayStr,
      status: { $in: [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE] },
    }).sort({ calledAt: -1, updatedAt: -1 }).select('tokenNumber status').lean();
    const estimatedWaitMinutes = waitingCount > 0
      ? Math.max(1, Math.ceil(waitingCount * (counter.queueConfiguration?.estimatedServiceDuration || 15)))
      : 0;
    return {
      ...counter,
      waitingCount,
      estimatedWaitMinutes,
      currentServingToken: servingEntry?.tokenNumber || null,
      currentServingStatus: servingEntry?.status || null,
    };
  }));
  return enriched;
};

const updateCounterStatus = async (organizationId, counterId, { status, staffId }) => {
  const counter = await Counter.findOne({ _id: counterId, organizationId });
  if (!counter) {
    throw new AppError('Counter not found', 404);
  }

  if (status) counter.status = status;
  if (staffId !== undefined) counter.currentStaffId = staffId || null;

  await counter.save();
  return counter;
};

const updateCounter = async (organizationId, counterId, updates) => {
  const counter = await Counter.findOne({ _id: counterId, organizationId });
  if (!counter) {
    throw new AppError('Counter not found', 404);
  }

  const { name, category, description, status } = updates;

  if (name !== undefined) {
    const existing = await Counter.findOne({
      organizationId,
      name: name.trim(),
      _id: { $ne: counterId },
    });
    if (existing) {
      throw new AppError(`Counter '${name}' already exists in this organization`, 409);
    }
    counter.name = name.trim();
  }
  if (category !== undefined) counter.category = category.trim();
  if (description !== undefined) counter.description = description.trim();
  if (status !== undefined) counter.status = status;

  const queueConfiguration = normalizeQueueConfiguration(updates);
  if (Object.keys(queueConfiguration).length > 0) {
    counter.queueConfiguration = {
      ...(counter.queueConfiguration?.toObject ? counter.queueConfiguration.toObject() : (counter.queueConfiguration || {})),
      ...queueConfiguration,
    };
  }

  await counter.save();
  return counter;
};

const deleteCounter = async (organizationId, counterId) => {
  const counter = await Counter.findOne({ _id: counterId, organizationId });
  if (!counter) {
    throw new AppError('Counter not found', 404);
  }

  // Safety check: prevent deletion if counter has active waiting entries.
  const activeCount = await QueueEntryModel.countDocuments({
    organizationId,
    assignedCounterId: counterId,
    status: { $in: ['WAITING', 'CALLED', 'IN_SERVICE'] },
  });
  if (activeCount > 0) {
    throw new AppError(
    `Cannot delete counter with ${activeCount} active queue entries. Complete or cancel them first.`,
      409
    );
  }

  await Counter.deleteOne({ _id: counterId, organizationId });
  return { deleted: true, counterId };
};

module.exports = {
  // Legacy department/service operations (backward compatibility)
  listDepartmentBranches,
  createDepartment,
  listDepartments,
  createService,
  listServices,
  updateServiceAppointmentSettings,
  // Simplified counter operations
  createCounter,
  listCounters,
  updateCounterStatus,
  updateCounter,
  deleteCounter,
};
