const Service = require('../models/Service');
const Counter = require('../models/Counter');
const { QueueEntry } = require('../models/QueueEntry');
const { getOperationalDateStr, getBranchTimeZone } = require('../utils/operationalTime');

/**
 * Intelligent Wait-Time Calculation Service
 * Computes predicted wait time based on queue depth, active counters, and historical service durations.
 */
const calculateEstimatedWaitTime = async (serviceId, peopleAhead) => {
  if (peopleAhead <= 0) {
    return {
      estimatedWaitMinutes: 0,
      avgServiceDurationMin: 15,
      activeCountersCount: 1,
    };
  }

  // 1. Fetch service configuration
  const service = await Service.findById(serviceId);
  const fallbackDuration = service ? service.estimatedDurationMin : 15;

  // 2. Count active counters supporting this service
  const activeCountersCount = await Counter.countDocuments({
    supportedServiceIds: serviceId,
    status: 'ACTIVE',
  });
  const effectiveCounters = Math.max(1, activeCountersCount);

  // 3. Compute rolling average of last 10 completed entries today
  //    ("today" is the service branch's operational date — BUG-08).
  const todayStr = getOperationalDateStr(await getBranchTimeZone(service ? service.branchId : null));
  const recentCompleted = await QueueEntry.find({
    serviceId,
    date: todayStr,
    status: 'COMPLETED',
    'metrics.serviceTimeSeconds': { $gt: 0 },
  })
    .sort({ serviceCompletedAt: -1 })
    .limit(10)
    .select('metrics.serviceTimeSeconds');

  let avgServiceDurationMin = fallbackDuration;
  if (recentCompleted.length > 0) {
    const totalSec = recentCompleted.reduce((acc, curr) => acc + curr.metrics.serviceTimeSeconds, 0);
    avgServiceDurationMin = Math.round(totalSec / recentCompleted.length / 60) || fallbackDuration;
  }

  // Formula: ceil((peopleAhead * avgServiceDurationMin) / effectiveCounters)
  const estimatedWaitMinutes = Math.max(
    1,
    Math.ceil((peopleAhead * avgServiceDurationMin) / effectiveCounters)
  );

  return {
    estimatedWaitMinutes,
    avgServiceDurationMin,
    activeCountersCount: effectiveCounters,
  };
};

module.exports = {
  calculateEstimatedWaitTime,
};
