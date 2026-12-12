const { QueueEntry } = require('../models/QueueEntry');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const Queue = require('../models/Queue');
const Branch = require('../models/Branch');
const { getOperationalDateStr, getZonedHour, normalizeTimeZone } = require('../utils/operationalTime');

/**
 * Analytics Service
 * Provides comprehensive real-time and historical operational intelligence for organization managers.
 */
const getOverviewAnalytics = async (organizationId, { branchId, date } = {}) => {
  // Default reporting day is branch-local (BUG-08). Branch-scoped reports use
  // that branch's timezone; org-wide reports cover every branch-local
  // "today" (branches in different zones may disagree near midnight) while
  // the returned `date` remains a single representative operational date.
  let targetDate = date || null;
  let bucketTimeZone = 'UTC';
  if (!targetDate) {
    if (branchId) {
      const branch = await Branch.findById(branchId).select('timezone').lean();
      bucketTimeZone = normalizeTimeZone(branch && branch.timezone);
      targetDate = getOperationalDateStr(bucketTimeZone);
    } else {
      const branches = await Branch.find({ organizationId }).select('timezone').lean();
      const dates = [...new Set((branches.length ? branches : [{}]).map((b) => getOperationalDateStr(normalizeTimeZone(b.timezone))))];
      targetDate = dates[0];
    }
  } else if (branchId) {
    const branch = await Branch.findById(branchId).select('timezone').lean();
    bucketTimeZone = normalizeTimeZone(branch && branch.timezone);
  }

  const query = { organizationId };
  if (date) {
    query.date = targetDate;
  } else if (branchId) {
    query.date = targetDate;
  } else {
    const branches = await Branch.find({ organizationId }).select('timezone').lean();
    const dates = [...new Set((branches.length ? branches : [{}]).map((b) => getOperationalDateStr(normalizeTimeZone(b.timezone))))];
    query.date = dates.length === 1 ? dates[0] : { $in: dates };
  }
  if (branchId) {
    query.branchId = branchId;
  }

  // 1. Fetch entries for the targeted day
  const entries = await QueueEntry.find(query).lean();

  let totalIssued = entries.length;
  let totalServed = 0;
  let totalWaiting = 0;
  let totalCancelled = 0;
  let totalNoShow = 0;
  let totalWaitSeconds = 0;
  let waitCount = 0;
  let totalServiceSeconds = 0;
  let serviceCount = 0;

  let walkInCount = 0;
  let appointmentCount = 0;

  // Initialize 24-hour distribution bucket
  const hourlyMap = {};
  for (let h = 8; h <= 19; h++) {
    const label = `${h.toString().padStart(2, '0')}:00`;
    hourlyMap[label] = { hour: label, issued: 0, served: 0 };
  }

  // Counter throughput tracking
  const counterServedMap = {};

  // Service breakdown tracking
  const serviceStatsMap = {};

  for (const entry of entries) {
    if (entry.entryType === 'APPOINTMENT') {
      appointmentCount++;
    } else {
      walkInCount++;
    }

    // Hourly join volume (bucketed in the reporting branch's timezone)
    if (entry.joinedAt) {
      const joinHour = getZonedHour(new Date(entry.joinedAt), bucketTimeZone);
      const label = `${joinHour.toString().padStart(2, '0')}:00`;
      if (hourlyMap[label]) {
        hourlyMap[label].issued++;
      }
    }

    const sId = entry.serviceId.toString();
    if (!serviceStatsMap[sId]) {
      serviceStatsMap[sId] = { totalIssued: 0, totalServed: 0, totalWaiting: 0 };
    }
    serviceStatsMap[sId].totalIssued++;

    if (entry.status === 'COMPLETED') {
      totalServed++;
      serviceStatsMap[sId].totalServed++;

      if (entry.assignedCounterId) {
        const cId = entry.assignedCounterId.toString();
        counterServedMap[cId] = (counterServedMap[cId] || 0) + 1;
      }

      if (entry.serviceCompletedAt) {
        const compHour = getZonedHour(new Date(entry.serviceCompletedAt), bucketTimeZone);
        const label = `${compHour.toString().padStart(2, '0')}:00`;
        if (hourlyMap[label]) {
          hourlyMap[label].served++;
        }
      }

      if (entry.metrics?.serviceTimeSeconds > 0) {
        totalServiceSeconds += entry.metrics.serviceTimeSeconds;
        serviceCount++;
      } else if (entry.serviceStartedAt && entry.serviceCompletedAt) {
        const durationSec = Math.round((new Date(entry.serviceCompletedAt) - new Date(entry.serviceStartedAt)) / 1000);
        if (durationSec > 0) {
          totalServiceSeconds += durationSec;
          serviceCount++;
        }
      }

      if (entry.metrics?.waitTimeSeconds > 0) {
        totalWaitSeconds += entry.metrics.waitTimeSeconds;
        waitCount++;
      } else if (entry.joinedAt && entry.calledAt) {
        const waitSec = Math.round((new Date(entry.calledAt) - new Date(entry.joinedAt)) / 1000);
        if (waitSec > 0) {
          totalWaitSeconds += waitSec;
          waitCount++;
        }
      }
    } else if (entry.status === 'WAITING' || entry.status === 'CALLED' || entry.status === 'IN_SERVICE') {
      totalWaiting++;
      serviceStatsMap[sId].totalWaiting++;
    } else if (entry.status === 'CANCELLED') {
      totalCancelled++;
    } else if (entry.status === 'NO_SHOW' || entry.status === 'SKIPPED') {
      totalNoShow++;
    }
  }

  const avgWaitTimeMinutes = waitCount > 0 ? Math.round((totalWaitSeconds / waitCount / 60) * 10) / 10 : 0;
  const avgServiceTimeMinutes = serviceCount > 0 ? Math.round((totalServiceSeconds / serviceCount / 60) * 10) / 10 : 0;

  // 2. Fetch service details
  const serviceQuery = { organizationId, status: 'ACTIVE' };
  if (branchId) serviceQuery.branchId = branchId;
  const servicesList = await Service.find(serviceQuery).lean();

  const servicesBreakdown = servicesList.map((s) => {
    const sId = s._id.toString();
    const stats = serviceStatsMap[sId] || { totalIssued: 0, totalServed: 0, totalWaiting: 0 };
    return {
      serviceId: s._id,
      name: s.name,
      prefix: s.prefix,
      estimatedDurationMin: s.estimatedDurationMin,
      ...stats,
    };
  });

  // 3. Fetch counter details
  const counterQuery = { organizationId };
  if (branchId) counterQuery.branchId = branchId;
  const countersList = await Counter.find(counterQuery).populate('currentStaffId', 'name').lean();

  const countersBreakdown = countersList.map((c) => {
    const cId = c._id.toString();
    return {
      counterId: c._id,
      counterNumber: c.counterNumber,
      status: c.status,
      staffName: c.currentStaffId?.name || 'Unassigned',
      servedToday: counterServedMap[cId] || 0,
    };
  });

  return {
    date: targetDate,
    summary: {
      totalIssued,
      totalServed,
      totalWaiting,
      totalCancelled,
      totalNoShow,
      avgWaitTimeMinutes,
      avgServiceTimeMinutes,
      walkInCount,
      appointmentCount,
      completionRate: totalIssued > 0 ? Math.round((totalServed / totalIssued) * 100) : 0,
    },
    hourlyDistribution: Object.values(hourlyMap),
    servicesBreakdown,
    countersBreakdown,
  };
};

module.exports = {
  getOverviewAnalytics,
};
