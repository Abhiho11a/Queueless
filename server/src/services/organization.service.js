const { Organization } = require('../models/Organization');
const Branch = require('../models/Branch');
const { AppError } = require('../utils/apiResponse');
const { getOperationalDateStr, normalizeTimeZone } = require('../utils/operationalTime');

/**
 * Generate a clean URL slug from name
 */
const generateSlug = (name) => {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

/**
 * Create a new organization (Tenant Onboarding)
 */
const createOrganization = async (data, adminUser, session = null) => {
  let baseSlug = generateSlug(data.name);
  let slug = baseSlug;
  let counter = 1;

  while (await Organization.findOne({ slug }).session(session || undefined)) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }

  const org = await Organization.create([
    {
      name: data.name,
      slug,
      industryType: data.industryType || 'OTHER',
      logoUrl: data.logoUrl || '',
      branding: data.branding || {},
      settings: data.settings || {},
    },
  ], { session });

  // Automatically create a default "Main Branch" for new organizations
  await Branch.create([
    {
      organizationId: org[0]._id,
      name: 'Main Branch',
      code: 'MAIN',
    },
  ], { session });

  return org[0];
};

/**
 * Public discovery list with search, industry filter, and pagination.
 * Organizations are discoverable as soon as they are provisioned or onboarded
 * so customers can find them while the owner finishes setup. Suspended,
 * archived, and explicitly inactive organizations remain hidden.
 *
 * Hardening (BUG-09): the search term is escaped before use as a regex (it is
 * literal text, never a pattern), and pagination is clamped
 * (page >= 1, 1 <= limit <= 100) mirroring platform.service parsePagination.
 * Non-string search/industry values (e.g. object-valued query params) are
 * ignored rather than reaching the query layer.
 */
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseDirectoryPagination = ({ page, limit }) => {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 12));
  return { page: parsedPage, limit: parsedLimit, skip: (parsedPage - 1) * parsedLimit };
};

const listOrganizations = async ({ search, industry, page = 1, limit = 12 }) => {
  const query = { status: { $in: ['ACTIVE', 'ONBOARDING', 'PENDING_OWNER_ACTIVATION'] } };

  if (typeof search === 'string' && search.trim()) {
    query.name = { $regex: escapeRegExp(search.trim().slice(0, 100)), $options: 'i' };
  }

  if (typeof industry === 'string' && industry && industry !== 'ALL') {
    query.industryType = industry;
  }

  const { page: safePage, limit: safeLimit, skip } = parseDirectoryPagination({ page, limit });

  const [items, total] = await Promise.all([
    Organization.find(query)
      .select('name slug industryType logoUrl branding status settings')
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    Organization.countDocuments(query),
  ]);

  // Enrich organizations with branch count & active service count
  const orgIds = items.map((org) => org._id);
  const [branchCounts, serviceCounts] = await Promise.all([
    Branch.aggregate([
      { $match: { organizationId: { $in: orgIds }, status: 'ACTIVE' } },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]),
    require('../models/Service').aggregate([
      { $match: { organizationId: { $in: orgIds }, status: 'ACTIVE' } },
      { $group: { _id: '$organizationId', count: { $sum: 1 } } },
    ]),
  ]);

  const branchCountMap = new Map(branchCounts.map((b) => [b._id.toString(), b.count]));
  const serviceCountMap = new Map(serviceCounts.map((s) => [s._id.toString(), s.count]));

  const enrichedItems = items.map((org) => ({
    ...org,
    branchCount: branchCountMap.get(org._id.toString()) || 0,
    serviceCount: serviceCountMap.get(org._id.toString()) || 0,
  }));

  return {
    items: enrichedItems,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
};

/**
 * Get organization profile by slug (public). Keep the same discovery lifecycle
 * policy as listOrganizations so a newly provisioned organization can be opened
 * from the directory immediately.
 */
const getOrganizationBySlug = async (slug) => {
  const org = await Organization.findOne({
    slug,
    status: { $in: ['ACTIVE', 'ONBOARDING', 'PENDING_OWNER_ACTIVATION'] },
  });
  if (!org) {
    throw new AppError('Organization not found', 404);
  }

  const branches = await Branch.find({ organizationId: org._id, status: 'ACTIVE' }).lean();

  const Service = require('../models/Service');
  const Queue = require('../models/Queue');
  const Counter = require('../models/Counter');

  const enrichedBranches = await Promise.all(
    branches.map(async (branch) => {
      const services = await Service.find({ branchId: branch._id, status: 'ACTIVE' }).select('name prefix estimatedDurationMin').lean();
      const serviceIds = services.map((s) => s._id);
      // Operational "today" is branch-local (BUG-08).
      const todayStr = getOperationalDateStr(normalizeTimeZone(branch.timezone));
      const queues = await Queue.find({ serviceId: { $in: serviceIds }, date: todayStr }).lean();
      const totalWaiting = queues.reduce((sum, q) => sum + (q.totalWaiting || 0), 0);
      const activeQueuesCount = queues.filter((q) => q.status === 'OPEN').length;

      return {
        ...branch,
        serviceCount: services.length,
        totalWaiting,
        activeQueuesCount,
        services,
        operatingHours: branch.operatingHours || { open: '09:00', close: '18:00' },
      };
    })
  );

  // Fetch counters belonging to this organization (include inactive so customers
  // can see availability status; inactive counters are shown as unavailable).
  const counters = await Counter.find({ organizationId: org._id })
    .populate('currentStaffId', 'name email')
    .sort({ name: 1 })
    .lean();

  const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
  const todayStr = getOperationalDateStr(normalizeTimeZone(org?.timezone || 'UTC'));
  const enrichedCounters = await Promise.all(counters.map(async (counter) => {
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

    let avgServiceDurationMin = counter.queueConfiguration?.estimatedServiceDuration || 15;
    const recentCompleted = await QueueEntry.find({
      counterId: counter._id,
      date: todayStr,
      status: QUEUE_ENTRY_STATUS.COMPLETED,
      'metrics.serviceTimeSeconds': { $gt: 0 },
    }).sort({ serviceCompletedAt: -1 }).limit(10).select('metrics.serviceTimeSeconds').lean();
    if (recentCompleted.length > 0) {
      const totalSec = recentCompleted.reduce((acc, curr) => acc + (curr.metrics?.serviceTimeSeconds || 0), 0);
      avgServiceDurationMin = Math.round(totalSec / recentCompleted.length / 60) || avgServiceDurationMin;
    }
    const estimatedWaitMinutes = waitingCount > 0 ? Math.max(1, Math.ceil(waitingCount * avgServiceDurationMin)) : 0;

    return {
      ...counter,
      waitingCount,
      estimatedWaitMinutes,
      currentServingToken: servingEntry?.tokenNumber || null,
      currentServingStatus: servingEntry?.status || null,
    };
  }));

  return {
    organization: org,
    branches: enrichedBranches,
    counters: enrichedCounters,
  };
};

/**
 * Get an organization's profile for an authenticated owner/member.
 * Unlike public discovery, this includes ONBOARDING organizations after owner
 * acceptance. Public routes remain active-only.
 */
const getOrganizationProfileForMember = async (organizationId) => {
  if (!organizationId) {
    throw new AppError('Organization not found', 404);
  }

  const org = await Organization.findOne({
    _id: organizationId,
    status: { $in: ['ACTIVE', 'ONBOARDING', 'PENDING_OWNER_ACTIVATION', 'INACTIVE'] },
  });
  if (!org) {
    throw new AppError('Organization not found', 404);
  }

  const branches = await Branch.find({ organizationId: org._id, status: 'ACTIVE' }).lean();
  const Service = require('../models/Service');
  const Queue = require('../models/Queue');

  const enrichedBranches = await Promise.all(
    branches.map(async (branch) => {
      const services = await Service.find({
        branchId: branch._id,
        status: 'ACTIVE',
      }).select('name prefix estimatedDurationMin').lean();
      const serviceIds = services.map((service) => service._id);
      // Operational "today" is branch-local (BUG-08).
      const todayStr = getOperationalDateStr(normalizeTimeZone(branch.timezone));
      const queues = await Queue.find({
        serviceId: { $in: serviceIds },
        date: todayStr,
      }).lean();
      const totalWaiting = queues.reduce((sum, queue) => sum + (queue.totalWaiting || 0), 0);
      const activeQueuesCount = queues.filter((queue) => queue.status === 'OPEN').length;

      return {
        ...branch,
        serviceCount: services.length,
        totalWaiting,
        activeQueuesCount,
        services,
        operatingHours: branch.operatingHours || { open: '09:00', close: '18:00' },
      };
    })
  );

  return {
    organization: org,
    branches: enrichedBranches,
  };
};

/**
 * Update organization settings/profile (Admin only)
 */
const updateOrganization = async (orgId, updates) => {
  const org = await Organization.findById(orgId);
  if (!org) {
    throw new AppError('Organization not found', 404);
  }

  if (updates.name && updates.name !== org.name) {
    org.name = updates.name;
  }
  if (updates.industryType) org.industryType = updates.industryType;
  if (updates.logoUrl !== undefined) org.logoUrl = updates.logoUrl;
  if (updates.branding) {
    org.branding = { ...org.branding.toObject?.() ?? org.branding, ...updates.branding };
  }
  if (updates.settings) {
    // Deep-merge settings to preserve nested objects (e.g. notificationPreferences)
    // that the client may not include in a partial update.
    const currentSettings = org.settings.toObject?.() ?? org.settings ?? {};
    const incomingSettings = { ...updates.settings };

    // Merge notificationPreferences deeply if present
    if (incomingSettings.notificationPreferences) {
      incomingSettings.notificationPreferences = {
        ...(currentSettings.notificationPreferences ?? {}),
        ...incomingSettings.notificationPreferences,
      };
    }

    org.settings = { ...currentSettings, ...incomingSettings };
  }

  await org.save();
  return org;
};

/**
 * Branch management
 */
const createBranch = async (organizationId, branchData) => {
  const existingCode = await Branch.findOne({
    organizationId,
    code: branchData.code.toUpperCase(),
  });

  if (existingCode) {
    throw new AppError(`Branch code '${branchData.code}' is already in use within your organization`, 409);
  }

  const branch = await Branch.create({
    ...branchData,
    organizationId,
    code: branchData.code.toUpperCase(),
  });

  return branch;
};

const listBranches = async (organizationId) => {
  return await Branch.find({ organizationId }).sort({ createdAt: 1 });
};

const updateBranch = async (organizationId, branchId, updates) => {
  const branch = await Branch.findOne({ _id: branchId, organizationId });
  if (!branch) {
    throw new AppError('Branch not found', 404);
  }

  if (updates.code && updates.code.toUpperCase() !== branch.code) {
    const existingCode = await Branch.findOne({
      organizationId,
      code: updates.code.toUpperCase(),
      _id: { $ne: branchId },
    });
    if (existingCode) {
      throw new AppError(`Branch code '${updates.code}' is already in use`, 409);
    }
    branch.code = updates.code.toUpperCase();
  }

  if (updates.name) branch.name = updates.name;
  if (updates.phone !== undefined) branch.phone = updates.phone;
  if (updates.address) branch.address = { ...branch.address, ...updates.address };
  if (updates.operatingHours) branch.operatingHours = updates.operatingHours;
  if (updates.status) branch.status = updates.status;
  if (updates.timezone !== undefined) branch.timezone = updates.timezone;

  await branch.save();
  return branch;
};

module.exports = {
  createOrganization,
  listOrganizations,
  escapeRegExp,
  parseDirectoryPagination,
  getOrganizationBySlug,
  getOrganizationProfileForMember,
  updateOrganization,
  createBranch,
  listBranches,
  updateBranch,
};
