const crypto = require('crypto');
const TokenSequence = require('../models/TokenSequence');
const Queue = require('../models/Queue');
const { QueueEntry, QUEUE_ENTRY_STATUS } = require('../models/QueueEntry');
const { Appointment, APPOINTMENT_STATUS } = require('../models/Appointment');
const SlotReservation = require('../models/SlotReservation');
const Service = require('../models/Service');
const Counter = require('../models/Counter');
const Branch = require('../models/Branch');
const { Organization } = require('../models/Organization');
const { AppError } = require('../utils/apiResponse');
const { calculateEstimatedWaitTime } = require('./estimation.service');
const { emitQueueStateChanged, emitTokenCalled, emitTicketUpdated } = require('../sockets/queueEvents');
const { getIO } = require('../config/socket');
const { emitAppointmentEvent } = require('../sockets/appointmentEvents');
const {
  getOperationalDateStr,
  normalizeTimeZone,
  getBranchTimeZone,
} = require('../utils/operationalTime');

// Secure capability token for public/guest ticket tracking. We persist only the
// SHA-256 hash; the raw token is returned once at join time to its owner.
const generateTrackToken = () => crypto.randomBytes(24).toString('hex');
const hashTrackToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');
const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
};

// Operational "today" is branch-local (BUG-08): the queue day, token
// sequences, and daily counters roll over at branch midnight, not UTC.
const getTodayDateStr = (timeZone) => getOperationalDateStr(normalizeTimeZone(timeZone));

/**
 * Guest phone identity normalization (BUG-23): formatting variants of the
 * same number (+91 98765-43210, +91-98765-43210, +919876543210) must collapse
 * to one identity so the one-active-ticket rule (app check + DB unique
 * index on activeTokenGroup) cannot be evaded by punctuation. A leading '+'
 * is dropped; a bare national number without country code intentionally
 * remains distinct from its country-coded form.
 */
const normalizePhone = (phone) => {
  if (phone === undefined || phone === null) return '';
  return String(phone).replace(/[\s\-().]/g, '').replace(/^\+/, '');
};

const assertValidPhone = (normalizedPhone) => {
  if (normalizedPhone && !/^\d{7,15}$/.test(normalizedPhone)) {
    throw new AppError('A valid phone number is required to join the queue.', 400);
  }
};

/**
 * Resolve the branch that owns a queue entry, tolerating both raw ObjectId
 * references and populated Service documents.
 */
const resolveEntryBranchId = async (entry) => {
  if (entry.branchId) return String(entry.branchId);
  const ref = entry.serviceId;
  if (!ref) return null;
  if (typeof ref === 'object' && ref.branchId) return String(ref.branchId);
  const service = await Service.findById(ref).select('branchId').lean();
  return service && service.branchId ? String(service.branchId) : null;
};

/**
 * Authoritative resource-level authorization for queue entries.
 *
 * Fails closed: the entry must belong to the caller's organization, and a
 * non-org-wide scope must contain at least one branch that owns the entry.
 * Scopeless memberships (branches: []) are rejected instead of being treated
 * as unrestricted (BUG-01 / BUG-12).
 */
const assertEntryInScope = async (
  entry,
  { organizationId, scope = null, assignedBranchId = null, isPlatformAdmin = false }
) => {
  // Platform admins (support oversight) may operate on any tenant's ticket;
  // the entry was already loaded by the caller, everything else is checked.
  if (isPlatformAdmin) return;

  if (!organizationId || String(entry.organizationId) !== String(organizationId)) {
    throw new AppError('You do not have access to this queue entry', 403);
  }

  const entryBranchId = await resolveEntryBranchId(entry);

  if (scope) {
    if (scope.orgWide) return;

    // Counter-wise architecture: a ticket bound to a counter that is explicitly
    // assigned to this membership is in scope even though the counter (and the
    // ticket) carry no branch.
    const scopeCounters = Array.isArray(scope.counters) ? scope.counters.map(String) : [];
    const entryCounterRef = entry.assignedCounterId || entry.counterId;
    const entryCounterId = entryCounterRef
      ? String(
          typeof entryCounterRef === 'object' && entryCounterRef._id
            ? entryCounterRef._id
            : entryCounterRef
        )
      : null;
    if (entryCounterId && scopeCounters.includes(entryCounterId)) return;

    const branches = Array.isArray(scope.branches) ? scope.branches.map(String) : [];
    if (branches.length === 0) {
      throw new AppError('Your membership has no branch scope for this action', 403);
    }
    if (!entryBranchId || !branches.includes(entryBranchId)) {
      throw new AppError('You do not have access to this queue entry branch', 403);
    }
    return;
  }

  // LEGACY mode: enforce the legacy assigned branch when one is present.
  if (assignedBranchId && (!entryBranchId || entryBranchId !== String(assignedBranchId))) {
    throw new AppError('You do not have access to this queue entry branch', 403);
  }
};

/**
 * Valid state transition dictionary
 */
const VALID_TRANSITIONS = {
  [QUEUE_ENTRY_STATUS.WAITING]: [
    QUEUE_ENTRY_STATUS.CALLED,
    QUEUE_ENTRY_STATUS.CANCELLED,
    QUEUE_ENTRY_STATUS.SKIPPED,
    QUEUE_ENTRY_STATUS.NO_SHOW,
  ],
  [QUEUE_ENTRY_STATUS.CALLED]: [
    QUEUE_ENTRY_STATUS.IN_SERVICE,
    QUEUE_ENTRY_STATUS.CALLED, // Re-call
    QUEUE_ENTRY_STATUS.SKIPPED,
    QUEUE_ENTRY_STATUS.NO_SHOW,
    QUEUE_ENTRY_STATUS.CANCELLED,
  ],
  [QUEUE_ENTRY_STATUS.IN_SERVICE]: [
    QUEUE_ENTRY_STATUS.COMPLETED,
    QUEUE_ENTRY_STATUS.CANCELLED,
  ],
  [QUEUE_ENTRY_STATUS.COMPLETED]: [],
  [QUEUE_ENTRY_STATUS.SKIPPED]: [QUEUE_ENTRY_STATUS.WAITING, QUEUE_ENTRY_STATUS.CALLED],
  [QUEUE_ENTRY_STATUS.NO_SHOW]: [QUEUE_ENTRY_STATUS.WAITING],
  [QUEUE_ENTRY_STATUS.CANCELLED]: [],
};

/**
 * Get or create daily Queue container for a counter (simplified architecture).
 * Falls back to service-based queue for legacy entries.
 */
const getOrCreateDailyQueue = async ({ serviceId, counterId, date }) => {
  const todayStr = date || new Date().toISOString().split('T')[0];

  // Counter-wise queue (simplified architecture).
  if (counterId) {
    const counter = await Counter.findById(counterId).lean();
    if (!counter) {
      throw new AppError('Counter not found', 404);
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await Queue.findOne({ counterId, date: todayStr });
      if (existing) return existing;
      try {
        return await Queue.create({
          organizationId: counter.organizationId,
          branchId: counter.branchId || null,
          serviceId: null,
          counterId,
          date: todayStr,
          status: 'OPEN',
        });
      } catch (err) {
        if (err && err.code === 11000 && attempt < 2) continue;
        throw err;
      }
    }

    const queue = await Queue.findOne({ counterId, date: todayStr });
    if (!queue) {
      throw new AppError('Queue is currently unavailable for this counter', 409);
    }
    return queue;
  }

  // Legacy service-based queue (backward compatibility).
  const service = await Service.findById(serviceId);
  if (!service) {
    throw new AppError('Service desk not found', 404);
  }

  const legacyTodayStr = getTodayDateStr(await getBranchTimeZone(service.branchId));

  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await Queue.findOne({ serviceId, date: legacyTodayStr });
    if (existing) return existing;
    try {
      return await Queue.create({
        organizationId: service.organizationId,
        branchId: service.branchId,
        serviceId,
        date: legacyTodayStr,
        status: 'OPEN',
      });
    } catch (err) {
      if (err && err.code === 11000 && attempt < 2) continue;
      throw err;
    }
  }

  const queue = await Queue.findOne({ serviceId, date: legacyTodayStr });
  if (!queue) {
    throw new AppError('Queue is currently unavailable for this service', 409);
  }
  return queue;
};

/**
 * Atomic token issuance for a customer (counter-wise booking).
 * Supports both counter-wise (simplified architecture) and service-based (legacy) flows.
 */
const joinQueue = async ({
  serviceId,
  counterId,
  organizationId,
  customerId,
  customerName,
  customerPhone,
  customerEmail,
  notes,
  priorityScore = 0,
  appointmentId = null,
  entryType = 'WALK_IN',
}) => {
  let resolvedCounterId = null;
  let service = null;
  let branchDoc = null;
  let serviceOrg = null;
  let counter = null;

  // ── Counter selection validation (Counter-Wise Booking) ─────────
  // If a counterId is provided, validate it belongs to the correct org
  // and is active. Reject arbitrary/foreign counter IDs before any queue
  // state is mutated. Supports both new-style counters (name/category)
  // and legacy counters (branchId/departmentId/supportedServiceIds).
  if (counterId) {
    // Tenant isolation: when an organizationId is supplied (counter-wise
    // public booking), the counter must belong to that organization.
    // Without it, a guessed foreign counter ID could be booked against.
    const counterQuery = { _id: counterId, status: 'ACTIVE' };
    if (organizationId) {
      counterQuery.organizationId = organizationId;
    }
    counter = await Counter.findOne(counterQuery).lean();

    if (!counter) {
      throw new AppError(
        'Selected counter is not available.',
        400,
        null,
        'INVALID_COUNTER'
      );
    }

    // Resolve organization from counter for tenant isolation.
    const counterOrg = await Organization.findById(counter.organizationId).select('_id status settings').lean();
    if (!counterOrg || ['SUSPENDED', 'ARCHIVED', 'INACTIVE'].includes(counterOrg.status)) {
      throw new AppError('This organization is not accepting walk-ins right now.', 409);
    }
    if (counterOrg.settings && counterOrg.settings.allowWalkIns === false) {
      throw new AppError('This organization is not accepting walk-ins right now.', 409);
    }

    serviceOrg = counterOrg;
    resolvedCounterId = counter._id;
  }

  // Legacy service-based flow (backward compatibility).
  if (serviceId) {
    service = await Service.findById(serviceId);
    if (!service) {
      throw new AppError('Service desk not found', 404);
    }

    // Walk-in eligibility (BUG-14).
    if (service.status !== 'ACTIVE') {
      throw new AppError('This service is not accepting walk-ins right now.', 409);
    }
    branchDoc = await Branch.findById(service.branchId).select('status').lean();
    if (!branchDoc) {
      throw new AppError('Service location is unavailable.', 404);
    }
    if (branchDoc.status !== 'ACTIVE') {
      throw new AppError('This branch is not accepting walk-ins right now.', 409);
    }
    if (!serviceOrg) {
      serviceOrg = await Organization.findById(service.organizationId).select('status settings').lean();
      if (!serviceOrg) {
        throw new AppError('Service location is unavailable.', 404);
      }
      if (['SUSPENDED', 'ARCHIVED', 'INACTIVE'].includes(serviceOrg.status)) {
        throw new AppError('This organization is not accepting walk-ins right now.', 409);
      }
      if (serviceOrg.settings && serviceOrg.settings.allowWalkIns === false) {
        throw new AppError('This organization is not accepting walk-ins right now.', 409);
      }
    }

    // If counterId provided alongside serviceId, validate counter belongs to same org.
    if (resolvedCounterId && service) {
      if (String(counter.organizationId) !== String(service.organizationId)) {
        throw new AppError(
          'Selected counter does not belong to this service organization.',
          400,
          null,
          'INVALID_COUNTER'
        );
      }
    }
  }

  if (!serviceOrg) {
    throw new AppError('Unable to resolve organization context.', 400);
  }

  // Normalize guest phone identity once (BUG-23) and validate its shape.
  const normalizedCustomerPhone = customerPhone ? normalizePhone(customerPhone) : '';
  assertValidPhone(normalizedCustomerPhone);

  if (service && service.isAppointmentOnly && !appointmentId) {
    throw new AppError('This service accepts appointments only.', 409);
  }

  if (appointmentId) {
    const appointment = await Appointment.findById(appointmentId);
    if (
      !appointment ||
      (service && String(appointment.serviceId) !== String(service._id)) ||
      String(appointment.organizationId) !== String(serviceOrg._id) ||
      String(appointment.customerId) !== String(customerId)
    ) {
      throw new AppError('Appointment not found for this queue service.', 404);
    }
    if (appointment.status !== APPOINTMENT_STATUS.CHECKED_IN) {
      throw new AppError('Appointment must be checked in before it can join the queue.', 409);
    }

    const existingEntry = await QueueEntry.findOne({ appointmentId });
    if (existingEntry) {
      const existingQueue = await Queue.findById(existingEntry.queueId);
      const peopleAhead = await QueueEntry.countDocuments({
        counterId: existingEntry.counterId || null,
        serviceId: existingEntry.serviceId || null,
        date: existingEntry.date,
        status: QUEUE_ENTRY_STATUS.WAITING,
      });
      return {
        entry: existingEntry,
        queue: existingQueue,
        peopleAhead: Math.max(0, peopleAhead - 1),
        estimation: resolvedCounterId
          ? await calculateEstimatedWaitTimeForCounter(resolvedCounterId, Math.max(0, peopleAhead - 1))
          : await calculateEstimatedWaitTime(serviceId, Math.max(0, peopleAhead - 1)),
        trackToken: null,
      };
    }
  }

  let todayStr = new Date().toISOString().split('T')[0];
  if (service && service.branchId) {
    todayStr = getTodayDateStr(await getBranchTimeZone(service.branchId));
  } else if (resolvedCounterId && counter && counter.branchId) {
    todayStr = getTodayDateStr(await getBranchTimeZone(counter.branchId));
  }
  const queue = await getOrCreateDailyQueue({
    serviceId: service ? service._id : null,
    counterId: resolvedCounterId,
    date: todayStr,
  });

  if (queue.status !== 'OPEN') {
    throw new AppError('Queue is currently closed or paused', 400);
  }

  // ── Enforce one active token per customer at a time ────────────────
  const activeStatuses = [
    QUEUE_ENTRY_STATUS.WAITING,
    QUEUE_ENTRY_STATUS.CALLED,
    QUEUE_ENTRY_STATUS.IN_SERVICE,
  ];

  let activeTokenGroup = null;
  if (customerId) {
    activeTokenGroup = `C:${customerId}`;
  } else if (normalizedCustomerPhone) {
    activeTokenGroup = `P:${normalizedCustomerPhone}`;
  } else {
    throw new AppError('A phone number is required to join the virtual queue.', 400, null, 'MISSING_PHONE');
  }

  const queryConditions = [];
  if (customerId) {
    queryConditions.push({ customerId });
    queryConditions.push({ activeTokenGroup: `C:${customerId}` });
  }
  if (normalizedCustomerPhone) {
    queryConditions.push({ customerPhone: normalizedCustomerPhone });
    queryConditions.push({ activeTokenGroup: `P:${normalizedCustomerPhone}` });
  }
  if (customerEmail) {
    const trimmedEmail = String(customerEmail).trim().toLowerCase();
    if (trimmedEmail) {
      queryConditions.push({ customerEmail: trimmedEmail });
    }
  }

  const activeEntry = await QueueEntry.findOne({
    $or: queryConditions.length > 0 ? queryConditions : [{ activeTokenGroup }],
    date: todayStr,
    status: { $in: activeStatuses },
  });
  if (activeEntry) {
    const err = new AppError(
      `You already have an active ticket (${activeEntry.tokenNumber}). Please complete or cancel it before booking another token.`,
      400,
      null,
      'ACTIVE_QUEUE_EXISTS'
    );
    err.data = {
      token: activeEntry.tokenNumber,
      queueEntryId: activeEntry._id,
      status: activeEntry.status,
      serviceId: activeEntry.serviceId,
      counterId: activeEntry.counterId,
    };
    throw err;
  }

  // Atomic daily-capacity claim (BUG-10).
  const dailyCapacity = service ? Number(service.dailyCapacity || 0) : 0;
  let capacityClaimed = false;
  if (dailyCapacity > 0) {
    const claimed = await Queue.findOneAndUpdate(
      { _id: queue._id, status: 'OPEN', totalIssuedToday: { $lt: dailyCapacity } },
      { $inc: { totalIssuedToday: 1 } },
      { new: true }
    );
    if (!claimed) {
      throw new AppError('Daily capacity limit reached', 400);
    }
    capacityClaimed = true;
  }

  const releaseCapacityClaim = async () => {
    if (!capacityClaimed) return;
    capacityClaimed = false;
    await Queue.findByIdAndUpdate(queue._id, { $inc: { totalIssuedToday: -1 } }).catch(() => {});
  };

  // Atomic token sequence counter update.
  const seqKey = resolvedCounterId ? { counterId: resolvedCounterId, date: todayStr } : { serviceId, date: todayStr };
  let seqDoc = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      seqDoc = await TokenSequence.findOneAndUpdate(
        seqKey,
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );
      break;
    } catch (seqErr) {
      if (seqErr && seqErr.code === 11000 && attempt < 2) continue;
      await releaseCapacityClaim();
      throw seqErr;
    }
  }
  if (!seqDoc) {
    await releaseCapacityClaim();
    throw new AppError('Queue is currently unavailable', 409);
  }

  const prefix = service ? service.prefix : 'Q';
  const tokenNumber = `${prefix}-${seqDoc.seq}`;

  // Secure, unguessable capability token for guest ticket tracking.
  const trackToken = generateTrackToken();

  let entry;
  try {
    entry = await QueueEntry.create({
      organizationId: serviceOrg._id,
      branchId: service ? service.branchId : (resolvedCounterId ? null : null),
      serviceId: service ? service._id : null,
      counterId: resolvedCounterId || null,
      queueId: queue._id,
      customerId: customerId || null,
      customerName,
      customerPhone: normalizedCustomerPhone || '',
      customerEmail: customerEmail || '',
      tokenNumber,
      sequenceNumber: seqDoc.seq,
      date: todayStr,
      entryType: entryType || (appointmentId ? 'APPOINTMENT' : 'WALK_IN'),
      appointmentId: appointmentId || null,
      priorityScore,
      notes: notes || '',
      joinedAt: new Date(),
      assignedCounterId: resolvedCounterId || null,
      activeTokenGroup,
      trackTokenHash: hashTrackToken(trackToken),
    });
  } catch (createErr) {
    await releaseCapacityClaim();
    if (createErr.code === 11000) {
      const conflict = await QueueEntry.findOne({
        activeTokenGroup,
        date: todayStr,
        status: { $in: activeStatuses },
      });
      const err = new AppError(
        `You already have an active ticket (${conflict ? conflict.tokenNumber : ''}). Please complete or cancel it before booking another token.`,
        400,
        null,
        'ACTIVE_QUEUE_EXISTS'
      );
      if (conflict) {
        err.data = {
          token: conflict.tokenNumber,
          queueEntryId: conflict._id,
          status: conflict.status,
          serviceId: conflict.serviceId,
          counterId: conflict.counterId,
        };
      }
      throw err;
    }
    throw createErr;
  }

  // Update daily queue totals atomically.
  const activeWaiting = await QueueEntry.countDocuments({
    counterId: resolvedCounterId || null,
    serviceId: service ? service._id : null,
    date: todayStr,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });
  const queueUpdate = await Queue.findByIdAndUpdate(
    queue._id,
    {
      $set: { lastIssuedTokenNumber: tokenNumber, totalWaiting: activeWaiting },
      ...(!capacityClaimed ? { $inc: { totalIssuedToday: 1 } } : {}),
    },
    { new: true }
  );

  // Compute wait time estimation (counter-wise).
  const peopleAhead = Math.max(0, activeWaiting - 1);
  const estimation = resolvedCounterId
    ? await calculateEstimatedWaitTimeForCounter(resolvedCounterId, peopleAhead)
    : await calculateEstimatedWaitTime(serviceId, peopleAhead);

  // Broadcast real-time queue update.
  emitQueueStateChanged(serviceId || resolvedCounterId, {
    totalWaiting: activeWaiting,
    lastIssuedTokenNumber: tokenNumber,
    estimation,
  });

  // Emit counter-specific state updates for real-time counter cards.
  if (resolvedCounterId) {
    emitCounterStatesForCounter(resolvedCounterId);
  }

  return {
    entry,
    queue: queueUpdate || queue,
    peopleAhead,
    estimation,
    trackToken,
  };
};

/**
 * Compute and emit per-counter state for a service.
 * Waiting counts and ETAs are derived from actual queue entries assigned to
 * each counter (assignedCounterId), never hardcoded frontend values.
 */
const emitCounterStatesForService = async (serviceId) => {
  try {
    const service = await Service.findById(serviceId).lean();
    if (!service) return;

    const todayStr = getTodayDateStr(await getBranchTimeZone(service.branchId));

    const counters = await Counter.find({
      organizationId: service.organizationId,
      branchId: service.branchId,
      supportedServiceIds: service._id,
    }).lean();

    const counterStates = await Promise.all(
      counters.map(async (counter) => {
        const waitingCount = await QueueEntry.countDocuments({
          serviceId,
          date: todayStr,
          status: QUEUE_ENTRY_STATUS.WAITING,
          assignedCounterId: counter._id,
        });

        const estimation = await calculateEstimatedWaitTime(serviceId, waitingCount);

        const servingEntry = counter.currentServingEntryId
          ? await QueueEntry.findById(counter.currentServingEntryId)
            .select('tokenNumber status').lean()
          : null;

        return {
          _id: counter._id,
          counterNumber: counter.counterNumber,
          status: counter.status,
          waitingCount,
          estimatedWaitMinutes: estimation.estimatedWaitMinutes,
          currentServingToken:
            servingEntry &&
            [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE].includes(
              servingEntry.status
            )
              ? servingEntry.tokenNumber
              : null,
        };
      })
    );

    // Mark the shortest-wait eligible counter as recommended
    const activeCounters = counterStates.filter((c) => c.status === 'ACTIVE');
    if (activeCounters.length > 0) {
      const best = activeCounters.reduce(
        (a, b) => (a.estimatedWaitMinutes < b.estimatedWaitMinutes ? a : b)
      );
      best.isRecommended = true;
    }

    const { emitCounterStateChanged } = require('../sockets/queueEvents');
    emitCounterStateChanged(serviceId, counterStates);
  } catch (err) {
    console.warn('[Socket] Failed to emit counter states:', err.message);
  }
};

/**
 * Atomic "Call Next" ticket operation for a staff counter (counter-wise architecture).
 * Staff can only call next on counters they are assigned to within their organization.
 */
const callNext = async ({ counterId, staffId, organizationId, scope = null, assignedBranchId = null, force = false, isPlatformAdmin = false }) => {
  const counterQuery = isPlatformAdmin ? { _id: counterId } : { _id: counterId, organizationId };
  const counter = await Counter.findOne(counterQuery);
  if (!counter) {
    throw new AppError('Counter desk not found', 404);
  }

  // Counter-level authorization: staff can only operate counters in their organization.
  // Legacy branch-scope checks preserved for backward compatibility.
  if (scope && !isPlatformAdmin) {
    if (!scope.orgWide) {
      const branches = Array.isArray(scope.branches) ? scope.branches.map(String) : [];
      const counters = Array.isArray(scope.counters) ? scope.counters.map(String) : [];
      const counterInScope = counters.includes(String(counterId));

      // Counter-wise architecture: an org-owned counter has no branch, so the
      // explicit counter assignment is the authoritative grant. Legacy
      // branch-bound counters keep the branch-scope check below.
      if (!counterInScope) {
        if (branches.length === 0 && counters.length === 0) {
          throw new AppError('Your membership has no branch scope for this action', 403);
        }
        if (counter.branchId && !branches.includes(String(counter.branchId))) {
          throw new AppError('You do not have access to this counter branch', 403);
        }
        if (counters.length > 0) {
          throw new AppError('You do not have access to this counter', 403);
        }
      }
    }
  } else if (assignedBranchId && counter.branchId && String(counter.branchId) !== String(assignedBranchId)) {
    // LEGACY mode: honor the staff member's assigned branch.
    throw new AppError('You do not have access to this counter branch', 403);
  }

  // Busy-counter guard (BUG-13): never silently abandon the ticket this
  // counter is currently serving.
  const previousServingId = counter.currentServingEntryId || null;
  if (previousServingId) {
    const currentEntry = await QueueEntry.findById(previousServingId).select('status tokenNumber').lean();
    if (currentEntry && [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE].includes(currentEntry.status)) {
      if (!force) {
        throw new AppError(
          `Counter is currently serving ${currentEntry.tokenNumber}. Complete or skip it before calling next, or retry with force to abandon it.`,
          409
        );
      }
      const abandoned = await QueueEntry.findOneAndUpdate(
        { _id: currentEntry._id, status: currentEntry.status },
        { $set: { status: QUEUE_ENTRY_STATUS.SKIPPED, assignedCounterId: null } },
        { new: true }
      );
      if (abandoned) {
        emitTicketUpdated(abandoned._id, abandoned);
      }
    }
  }

  const todayStr = counter.branchId
    ? getTodayDateStr(await getBranchTimeZone(counter.branchId))
    : new Date().toISOString().split('T')[0];

  // Find next waiting ticket for this counter.
  // Prioritize entries explicitly assigned to this counter, then fall back
  // to legacy unassigned entries (backward compatibility).
  const nextEntry = await QueueEntry.findOneAndUpdate(
    {
      organizationId: counter.organizationId,
      date: todayStr,
      status: QUEUE_ENTRY_STATUS.WAITING,
      $or: [
        { counterId, assignedCounterId: counterId }, // customer-selected counter match
        {
          counterId: null,
          assignedCounterId: null,
          serviceId: { $in: (counter.supportedServiceIds || []).map((id) => id) },
        },
      ],
    },
    {
      $set: {
        status: QUEUE_ENTRY_STATUS.CALLED,
        assignedCounterId: counterId,
        servedByStaffId: staffId,
        calledAt: new Date(),
      },
    },
    {
      sort: { priorityScore: -1, sequenceNumber: 1 },
      new: true,
    }
  );

  if (!nextEntry) {
    return { entry: null, message: 'No waiting customers in queue' };
  }

  // Update ticket wait time metric.
  const waitTimeSeconds = Math.round((new Date() - new Date(nextEntry.joinedAt)) / 1000);
  await QueueEntry.updateOne(
    { _id: nextEntry._id, status: QUEUE_ENTRY_STATUS.CALLED },
    { $set: { 'metrics.waitTimeSeconds': waitTimeSeconds } }
  );
  nextEntry.metrics.waitTimeSeconds = waitTimeSeconds;

  // Update counter & queue state atomically.
  const updatedCounter = await Counter.findOneAndUpdate(
    { _id: counter._id, currentServingEntryId: previousServingId },
    { $set: { currentServingEntryId: nextEntry._id, currentStaffId: staffId } },
    { new: true }
  );
  if (!updatedCounter) {
    throw new AppError('Counter state changed while calling next. Please retry.', 409);
  }

  const activeWaiting = await QueueEntry.countDocuments({
    counterId: nextEntry.counterId || nextEntry.serviceId,
    date: todayStr,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });
  const queue = await Queue.findOneAndUpdate(
    { _id: nextEntry.queueId },
    { $set: { currentTokenNumber: nextEntry.tokenNumber, totalWaiting: activeWaiting } },
    { new: true }
  );

  // Broadcast real-time call next event
  emitTokenCalled(nextEntry.serviceId || nextEntry.counterId, nextEntry, updatedCounter);
  emitQueueStateChanged(nextEntry.serviceId || nextEntry.counterId, {
    currentTokenNumber: nextEntry.tokenNumber,
    totalWaiting: activeWaiting,
  });

  // Emit updated counter states for real-time counter cards
  if (nextEntry.counterId) {
    emitCounterStatesForCounter(nextEntry.counterId);
  }

  return { entry: nextEntry, counter: updatedCounter, queue };
};

/**
 * Transition ticket lifecycle state with strict state machine verification
 */
const updateEntryStatus = async (
  entryId,
  targetStatus,
  { staffId, organizationId, scope = null, assignedBranchId = null, isPlatformAdmin = false }
) => {
  const entry = await QueueEntry.findById(entryId);
  if (!entry) {
    throw new AppError('Queue ticket not found', 404);
  }

  // Cross-tenant / cross-branch guard (BUG-01, BUG-12): every status mutation
  // must prove organization ownership and branch scope. This is fail-closed.
  await assertEntryInScope(entry, { organizationId, scope, assignedBranchId, isPlatformAdmin });

  const allowed = VALID_TRANSITIONS[entry.status] || [];
  if (!allowed.includes(targetStatus)) {
    throw new AppError(`Cannot transition ticket state from '${entry.status}' to '${targetStatus}'`, 400);
  }

  const now = new Date();
  const previousStatus = entry.status;

  // Atomic conditional transition (BUG-11): the update only applies while
  // the ticket is still in the status we validated, so two concurrent
  // transitions cannot both pass and double-apply side effects.
  // activeTokenGroup is released ONLY on truly terminal states: SKIPPED /
  // NO_SHOW may legally return to WAITING, so their one-active-ticket
  // uniqueness must survive the transition.
  const RELEASE_GROUP_STATUSES = [QUEUE_ENTRY_STATUS.COMPLETED, QUEUE_ENTRY_STATUS.CANCELLED];
  const set = { status: targetStatus };
  if (RELEASE_GROUP_STATUSES.includes(targetStatus)) {
    set.activeTokenGroup = null;
  }
  if (targetStatus === QUEUE_ENTRY_STATUS.IN_SERVICE) {
    set.serviceStartedAt = now;
  } else if (targetStatus === QUEUE_ENTRY_STATUS.COMPLETED) {
    set.serviceCompletedAt = now;
    if (entry.serviceStartedAt) {
      set['metrics.serviceTimeSeconds'] = Math.round((now - new Date(entry.serviceStartedAt)) / 1000);
    }
    set['metrics.totalDurationSeconds'] = Math.round((now - new Date(entry.joinedAt)) / 1000);
  } else if (targetStatus === QUEUE_ENTRY_STATUS.CANCELLED) {
    set.cancelledAt = now;
  }

  const updatedEntry = await QueueEntry.findOneAndUpdate(
    { _id: entry._id, status: previousStatus },
    { $set: set },
    { new: true }
  );
  if (!updatedEntry) {
    throw new AppError('Ticket state changed concurrently. Please refresh and retry.', 409);
  }

  // Atomic queue counter side effects (BUG-11) — never read-modify-write,
  // and only after the transition itself has committed.
  if (targetStatus === QUEUE_ENTRY_STATUS.COMPLETED) {
    await Queue.findByIdAndUpdate(entry.queueId, { $inc: { totalServedToday: 1 } }).catch(() => {});
  }
  if (
    previousStatus === QUEUE_ENTRY_STATUS.WAITING &&
    [QUEUE_ENTRY_STATUS.CANCELLED, QUEUE_ENTRY_STATUS.SKIPPED, QUEUE_ENTRY_STATUS.NO_SHOW].includes(targetStatus)
  ) {
    await Queue.findOneAndUpdate(
      { _id: entry.queueId, totalWaiting: { $gt: 0 } },
      { $inc: { totalWaiting: -1 } }
    ).catch(() => {});
  }

  // Cursor clearing (BUG-11): a terminal transition out of CALLED/IN_SERVICE
  // must not leave the counter (or the daily queue display) pointing at a
  // dead ticket.
  if (
    [QUEUE_ENTRY_STATUS.COMPLETED, QUEUE_ENTRY_STATUS.SKIPPED, QUEUE_ENTRY_STATUS.NO_SHOW, QUEUE_ENTRY_STATUS.CANCELLED].includes(targetStatus) &&
    [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE].includes(previousStatus)
  ) {
    await Counter.findOneAndUpdate(
      { currentServingEntryId: entry._id },
      { $set: { currentServingEntryId: null } }
    ).catch(() => {});
    await Queue.findOneAndUpdate(
      { _id: entry.queueId, currentTokenNumber: entry.tokenNumber },
      { $set: { currentTokenNumber: null } }
    ).catch(() => {});
  }

  const entryForSync = updatedEntry;

  // If this queue entry is linked to an appointment, synchronize appointment terminal status
  if (entryForSync.appointmentId) {
    const terminalAppointmentStatus = {
      [QUEUE_ENTRY_STATUS.COMPLETED]: APPOINTMENT_STATUS.COMPLETED,
      [QUEUE_ENTRY_STATUS.CANCELLED]: APPOINTMENT_STATUS.CANCELLED,
      [QUEUE_ENTRY_STATUS.NO_SHOW]: APPOINTMENT_STATUS.NO_SHOW,
    }[targetStatus];
    if (terminalAppointmentStatus) {
      const appointment = await Appointment.findOneAndUpdate(
        {
          _id: entryForSync.appointmentId,
          status: { $in: [APPOINTMENT_STATUS.CHECKED_IN, APPOINTMENT_STATUS.IN_QUEUE] },
        },
        { $set: { status: terminalAppointmentStatus }, $unset: { bookingKey: 1 } },
        { new: true }
      );
      if (appointment) {
        const reservationFilter = {
          serviceId: appointment.serviceId,
          appointmentDate: appointment.appointmentDate,
          startTime: appointment.timeSlot.startTime,
          reserved: { $gt: 0 },
        };
        const reservationUpdate = { $inc: { reserved: -1 } };
        if (appointment.capacityReservationTracked) {
          reservationFilter.appointmentIds = appointment._id;
          reservationUpdate.$pull = { appointmentIds: appointment._id };
        }
        await SlotReservation.findOneAndUpdate(reservationFilter, reservationUpdate);
        emitAppointmentEvent(appointment, 'status_changed');
      }
    }
  }

  // Notify customer's private room to refresh dashboard statistics in real time
  if (entryForSync.customerId) {
    try {
      const io = getIO();
      io.to(`user:${entryForSync.customerId}`).emit('customer:stats_changed', {
        entryId: entryForSync._id,
        appointmentId: entryForSync.appointmentId || null,
        targetStatus,
        timestamp: new Date().toISOString(),
      });
    } catch (e) {
      // Non-fatal if socket not ready
    }
  }

  // Broadcast real-time ticket state change
  emitTicketUpdated(entryForSync._id, entryForSync);

  // Compute accurate active waiting count from active WAITING entries
  const activeWaiting = await QueueEntry.countDocuments({
    counterId: entryForSync.counterId || entryForSync.serviceId,
    date: entryForSync.date,
    status: QUEUE_ENTRY_STATUS.WAITING,
  });

  // Reconcile the stored waiting counter with the authoritative DB count.
  await Queue.findOneAndUpdate(
    { _id: entryForSync.queueId },
    { $set: { totalWaiting: activeWaiting } }
  ).catch(() => { });

  const estimation = entryForSync.counterId
    ? await calculateEstimatedWaitTimeForCounter(entryForSync.counterId, activeWaiting)
    : await calculateEstimatedWaitTime(entryForSync.serviceId, activeWaiting);

  emitQueueStateChanged(entryForSync.counterId || entryForSync.serviceId, {
    totalWaiting: activeWaiting,
    estimation,
    lastUpdatedEntryId: entryForSync._id,
    targetStatus,
  });

  // Emit updated counter states for real-time counter cards
  if (entryForSync.counterId) {
    emitCounterStatesForCounter(entryForSync.counterId);
  }

  return entryForSync;
};


/**
 * Track live queue ticket status for customer.
 *
 * Authorization:
 *  - Authenticated CUSTOMER: only their own entry.
 *  - Authenticated STAFF/ADMIN/SUPER_ADMIN: only entries of their org.
 *  - Guest (no session): must present the secure capability token that was
 *    returned at join time (single-use scoped access).
 */
const trackEntryStatus = async (entryId, viewer = {}) => {
  const entry = await QueueEntry.findById(entryId)
    .select('+trackTokenHash')
    .populate('serviceId', 'name prefix estimatedDurationMin')
    .populate('assignedCounterId', 'name category counterNumber');

  if (!entry) {
    throw new AppError('Queue ticket not found', 404);
  }

  // Resolve access.
  if (viewer.userId) {
    const isStaffOrAdmin = ['STAFF', 'ORGANIZATION_ADMIN', 'SUPER_ADMIN'].includes(viewer.role);
    const isOwner = entry.customerId && String(entry.customerId) === String(viewer.userId);
    const isSameOrg = isStaffOrAdmin && viewer.organizationId && String(entry.organizationId) === String(viewer.organizationId);
    if (!isOwner && !isSameOrg && !(viewer.role === 'SUPER_ADMIN')) {
      throw new AppError('You are not authorized to view this ticket', 403);
    }
  } else {
    // Guest: require the capability token. We hash the presented token and do a
    // constant-time compare against the stored hash (never store raw tokens).
    if (!viewer.trackToken || !safeEqual(hashTrackToken(viewer.trackToken), entry.trackTokenHash)) {
      throw new AppError('You are not authorized to view this ticket', 403);
    }
  }

  let peopleAhead = 0;
  let estimation = { estimatedWaitMinutes: 0 };

  // The populated service may be null when the service was deleted after the
  // ticket was issued (orphaned ticket, BUG-24): tracking must degrade to
  // "position unknown" instead of crashing on a null dereference.
  const resolvedServiceId = entry.serviceId ? (entry.serviceId._id || entry.serviceId) : null;
  const resolvedCounterId = entry.counterId || entry.assignedCounterId?._id || entry.assignedCounterId || null;

  if (entry.status === QUEUE_ENTRY_STATUS.WAITING && (resolvedCounterId || resolvedServiceId)) {
    const aheadQuery = {
      date: entry.date,
      status: QUEUE_ENTRY_STATUS.WAITING,
      $or: [
        { priorityScore: { $gt: entry.priorityScore } },
        { priorityScore: entry.priorityScore, sequenceNumber: { $lt: entry.sequenceNumber } },
      ],
    };
    if (resolvedCounterId) aheadQuery.counterId = resolvedCounterId;
    else aheadQuery.serviceId = resolvedServiceId;

    peopleAhead = await QueueEntry.countDocuments(aheadQuery);

    if (resolvedCounterId) {
      estimation = await calculateEstimatedWaitTimeForCounter(resolvedCounterId, peopleAhead);
    } else {
      estimation = await calculateEstimatedWaitTime(resolvedServiceId, peopleAhead);
    }
  }

  let currentServing = null;
  const servingQuery = {
    organizationId: entry.organizationId?._id || entry.organizationId,
    date: entry.date,
    status: { $in: [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE] },
  };
  const counterRef = entry.assignedCounterId?._id || entry.assignedCounterId || entry.counterId;
  if (counterRef) {
    servingQuery.counterId = counterRef;
  } else if (resolvedServiceId) {
    servingQuery.serviceId = resolvedServiceId;
  }
  const servingEntry = await QueueEntry.findOne(servingQuery)
    .sort({ calledAt: -1, updatedAt: -1 })
    .select('tokenNumber status')
    .lean();
  if (servingEntry) {
    currentServing = { tokenNumber: servingEntry.tokenNumber, status: servingEntry.status };
  }

  return {
    entry,
    peopleAhead,
    estimation,
    currentServing,
  };
};

/**
 * List waiting queue entries for supported counter services
 */
const listWaitingEntries = async (organizationId, serviceIds, { isPlatformAdmin = false } = {}) => {
  // Platform admins have no tenant of their own: scope their waiting-list
  // reads to explicitly named services rather than dumping every tenant's
  // queue (BUG-18). Without services there is nothing safe to return.
  if (isPlatformAdmin && (!serviceIds || serviceIds.length === 0)) {
    return [];
  }

  // Branch-local operational dates (BUG-08): branches in different zones can
  // legitimately be on different calendar days near midnight, so match the
  // set of branch-local "todays" for this organization.
  const branches = organizationId
    ? await Branch.find({ organizationId }).select('timezone').lean()
    : [];
  const operationalDates = [...new Set((branches.length ? branches : [{}]).map((b) => getTodayDateStr(b.timezone)))];
  const query = {
    date: operationalDates.length === 1 ? operationalDates[0] : { $in: operationalDates },
    status: { $in: [QUEUE_ENTRY_STATUS.WAITING, QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE] },
  };
  if (!isPlatformAdmin) {
    query.organizationId = organizationId;
  }

  if (serviceIds && serviceIds.length > 0) {
    query.serviceId = { $in: serviceIds };
  }

  return await QueueEntry.find(query)
    .populate('serviceId', 'name prefix')
    .sort({ priorityScore: -1, sequenceNumber: 1 });
};

/**
 * Recall ticket (re-triggers audio/visual notification)
 */
const recallEntry = async (entryId, { organizationId, scope = null, assignedBranchId = null, isPlatformAdmin = false }) => {
  const recallQuery = isPlatformAdmin ? { _id: entryId } : { _id: entryId, organizationId };
  const entry = await QueueEntry.findOne(recallQuery)
    .populate('serviceId', 'name prefix')
    .populate('assignedCounterId', 'name category counterNumber');

  if (!entry) {
    throw new AppError('Queue ticket not found', 404);
  }

  // Cross-tenant / cross-branch guard (BUG-01, BUG-12): fail closed.
  await assertEntryInScope(entry, { organizationId, scope, assignedBranchId, isPlatformAdmin });

  // Orphaned ticket whose service was deleted (BUG-24): there is no service
  // room to broadcast to — fail cleanly instead of crashing.
  const recalledServiceId = entry.serviceId ? (entry.serviceId._id || entry.serviceId) : null;
  if (!recalledServiceId) {
    throw new AppError("This ticket's service is no longer available.", 409);
  }

  if (entry.status !== QUEUE_ENTRY_STATUS.CALLED) {
    throw new AppError('Only called tickets can be recalled', 400);
  }

  entry.calledAt = new Date();
  await entry.save();

  // Broadcast recall event directly to customer room and service room
  emitTokenCalled(recalledServiceId, entry, entry.assignedCounterId);

  return entry;
};

/**
 * Customer marks their own ticket as completed (self-confirmation).
 * Only the owning customer (or guest with valid trackToken) may do this,
 * and only when the ticket is CALLED or IN_SERVICE.
 */
const completeEntryByCustomer = async (entryId, actor = {}) => {
  const entry = await QueueEntry.findById(entryId).select('+trackTokenHash');
  if (!entry) {
    throw new AppError('Queue ticket not found', 404);
  }

  const isOwner = actor.userId && entry.customerId && String(entry.customerId) === String(actor.userId);
  const isGuestOwner = !actor.userId && actor.trackToken && safeEqual(hashTrackToken(actor.trackToken), entry.trackTokenHash);

  if (!actor.userId && !actor.trackToken) {
    throw new AppError('Authentication or ticket capability token is required', 401);
  }
  if (!isOwner && !isGuestOwner) {
    throw new AppError('You are not authorized to complete this ticket', 403);
  }

  const allowed = [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE];
  if (!allowed.includes(entry.status)) {
    throw new AppError(`Cannot mark ticket as completed from '${entry.status}'`, 400);
  }

  const now = new Date();
  const set = {
    status: QUEUE_ENTRY_STATUS.COMPLETED,
    serviceCompletedAt: now,
    completedBy: 'CUSTOMER',
    activeTokenGroup: null,
  };
  if (entry.serviceStartedAt) {
    set['metrics.serviceTimeSeconds'] = Math.round((now - new Date(entry.serviceStartedAt)) / 1000);
  } else if (entry.calledAt) {
    set['metrics.serviceTimeSeconds'] = Math.round((now - new Date(entry.calledAt)) / 1000);
  }
  set['metrics.totalDurationSeconds'] = Math.round((now - new Date(entry.joinedAt)) / 1000);

  const updatedEntry = await QueueEntry.findOneAndUpdate(
    { _id: entry._id, status: entry.status },
    { $set: set },
    { new: true }
  );
  if (!updatedEntry) {
    throw new AppError('Ticket state changed concurrently. Please refresh and retry.', 409);
  }

  await Queue.findByIdAndUpdate(entry.queueId, { $inc: { totalServedToday: 1 } }).catch(() => {});

  if (entry.assignedCounterId) {
    await Counter.findOneAndUpdate(
      { _id: entry.assignedCounterId, currentEntryId: entry._id },
      { $set: { currentEntryId: null } }
    ).catch(() => {});
  }
  await Queue.findOneAndUpdate(
    { _id: entry.queueId, currentEntryId: entry._id },
    { $set: { currentEntryId: null } }
  ).catch(() => {});

  if (entry.appointmentId) {
    await Appointment.findByIdAndUpdate(entry.appointmentId, { $set: { status: APPOINTMENT_STATUS.COMPLETED } }).catch(() => {});
  }

  const updatedQueue = await Queue.findById(entry.queueId);
  const updatedCounter = entry.assignedCounterId ? await Counter.findById(entry.assignedCounterId) : null;
  emitTicketUpdated(updatedEntry);
  emitCounterStatesForCounter(entry.assignedCounterId, entry.serviceId);
  emitQueueStateChanged(entry.serviceId || entry.counterId, {
    currentTokenNumber: updatedQueue?.currentTokenNumber || null,
    totalWaiting: updatedQueue?.totalWaiting || 0,
  });

  return updatedEntry;
};

/**
 * Cancel a ticket. Only the owning customer, a guest with valid trackToken capability,
 * or an authorized staff/admin of the ticket's organization may cancel.
 */
const cancelEntry = async (entryId, actor = {}) => {
  const entry = await QueueEntry.findById(entryId).select('+trackTokenHash');
  if (!entry) {
    throw new AppError('Queue ticket not found', 404);
  }

  const isStaffOrAdmin = ['STAFF', 'ORGANIZATION_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
  const isOwner = actor.userId && entry.customerId && String(entry.customerId) === String(actor.userId);
  const isSameOrg = isStaffOrAdmin && actor.organizationId && String(entry.organizationId) === String(actor.organizationId);
  const isSuperAdmin = actor.role === 'SUPER_ADMIN';
  const isGuestOwner = !actor.userId && actor.trackToken && safeEqual(hashTrackToken(actor.trackToken), entry.trackTokenHash);

  if (!actor.userId && !actor.trackToken) {
    throw new AppError('Authentication or ticket capability token is required', 401);
  }

  if (!isOwner && !isSameOrg && !isSuperAdmin && !isGuestOwner) {
    throw new AppError('You are not authorized to cancel this ticket', 403);
  }

  return await updateEntryStatus(entryId, QUEUE_ENTRY_STATUS.CANCELLED, {
    staffId: isStaffOrAdmin ? actor.userId : null,
    organizationId: entry.organizationId,
  });
};

/**
 * Find a customer's active (unfinished) queue entry, scoped strictly to
 * customerId (source of truth for the customer's "My Queue" workspace).
 * Active = WAITING | CALLED | IN_SERVICE.
 */
const getActiveQueueForCustomer = async (customerId) => {
  const activeEntry = await QueueEntry.findOne({
    customerId,
    status: {
      $in: [
        QUEUE_ENTRY_STATUS.WAITING,
        QUEUE_ENTRY_STATUS.CALLED,
        QUEUE_ENTRY_STATUS.IN_SERVICE,
      ]
    },
  })
    .sort({ createdAt: -1 })
    .populate('serviceId', 'name prefix estimatedDurationMin')
    .populate('branchId', 'name address')
    .populate('organizationId', 'name slug')
    .populate('assignedCounterId', 'name category counterNumber');

  if (!activeEntry) {
    return null;
  }

  let peopleAhead = 0;
  let estimation = { estimatedWaitMinutes: 0 };

  if (activeEntry.status === QUEUE_ENTRY_STATUS.WAITING) {
    const resolvedCounterId = activeEntry.counterId || activeEntry.assignedCounterId?._id || activeEntry.assignedCounterId || null;
    const resolvedServiceId = activeEntry.serviceId?._id || activeEntry.serviceId || null;
    const aheadQuery = {
      date: activeEntry.date,
      status: QUEUE_ENTRY_STATUS.WAITING,
      $or: [
        { priorityScore: { $gt: activeEntry.priorityScore } },
        { priorityScore: activeEntry.priorityScore, sequenceNumber: { $lt: activeEntry.sequenceNumber } },
      ],
    };
    if (resolvedCounterId) aheadQuery.counterId = resolvedCounterId;
    else if (resolvedServiceId) aheadQuery.serviceId = resolvedServiceId;

    if (resolvedCounterId || resolvedServiceId) {
      peopleAhead = await QueueEntry.countDocuments(aheadQuery);
      if (resolvedCounterId) {
        estimation = await calculateEstimatedWaitTimeForCounter(resolvedCounterId, peopleAhead);
      } else {
        estimation = await calculateEstimatedWaitTime(resolvedServiceId, peopleAhead);
      }
    }
  }

  let currentServing = null;
  const servingQuery = {
    organizationId: activeEntry.organizationId?._id || activeEntry.organizationId,
    date: activeEntry.date,
    status: { $in: [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE] },
  };
  if (activeEntry.assignedCounterId?._id || activeEntry.assignedCounterId) {
    servingQuery.counterId = activeEntry.assignedCounterId._id || activeEntry.assignedCounterId;
  } else if (activeEntry.counterId) {
    servingQuery.counterId = activeEntry.counterId;
  } else if (activeEntry.serviceId?._id || activeEntry.serviceId) {
    servingQuery.serviceId = activeEntry.serviceId._id || activeEntry.serviceId;
  }
  const servingEntry = await QueueEntry.findOne(servingQuery)
    .sort({ calledAt: -1, updatedAt: -1 })
    .select('tokenNumber status')
    .lean();
  if (servingEntry) {
    currentServing = { tokenNumber: servingEntry.tokenNumber, status: servingEntry.status };
  }

  return {
    entry: activeEntry,
    peopleAhead,
    estimation,
    currentServing,
  };
};

/**
 * List queue entries processed by a specific staff member (Phase 2.6).
 * Scoped to the staff's authorized branches; never exposes other staff work.
 */
const listMyHistory = async ({ staffId, organizationId, scope = null, limit = 50, isPlatformAdmin = false }) => {
  // History is scoped to the caller's own work (servedByStaffId); for
  // platform admins there is no home organization to filter by (BUG-18).
  const query = { servedByStaffId: staffId };
  if (!isPlatformAdmin) {
    query.organizationId = organizationId;
  }

  if (scope && !scope.orgWide && scope.branches && scope.branches.length > 0) {
    query.branchId = { $in: scope.branches };
  }

  return QueueEntry.find(query)
    .sort({ updatedAt: -1 })
    .limit(limit)
    .populate('serviceId', 'name prefix')
    .populate('assignedCounterId', 'name category counterNumber')
    .lean();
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

/**
 * Compute and emit per-counter state for real-time counter cards.
 * Waiting counts and ETAs are derived from actual queue entries assigned to
 * each counter (counterId), never hardcoded frontend values.
 */
const emitCounterStatesForCounter = async (counterId) => {
  try {
    const counter = await Counter.findById(counterId).lean();
    if (!counter) return;

    const todayStr = new Date().toISOString().split('T')[0];

    const waitingCount = await QueueEntry.countDocuments({
      counterId,
      date: todayStr,
      status: QUEUE_ENTRY_STATUS.WAITING,
    });

    const estimation = await calculateEstimatedWaitTimeForCounter(counterId, waitingCount);

    const servingEntry = counter.currentServingEntryId
      ? await QueueEntry.findById(counter.currentServingEntryId)
        .select('tokenNumber status').lean()
      : null;

    const counterState = {
      _id: counter._id,
      name: counter.name,
      category: counter.category,
      description: counter.description,
      status: counter.status,
      waitingCount,
      estimatedWaitMinutes: estimation.estimatedWaitMinutes,
      currentServingToken:
        servingEntry &&
        [QUEUE_ENTRY_STATUS.CALLED, QUEUE_ENTRY_STATUS.IN_SERVICE].includes(
          servingEntry.status
        )
          ? servingEntry.tokenNumber
          : null,
    };

    const { emitCounterStateChanged } = require('../sockets/queueEvents');
    emitCounterStateChanged(counter.organizationId, [counterState]);
  } catch (err) {
    console.warn('[Socket] Failed to emit counter states:', err.message);
  }
};

module.exports = {
  joinQueue,
  callNext,
  updateEntryStatus,
  trackEntryStatus,
  getOrCreateDailyQueue,
  listWaitingEntries,
  recallEntry,
  cancelEntry,
  completeEntryByCustomer,
  getActiveQueueForCustomer,
  listMyHistory,
  normalizePhone,
  calculateEstimatedWaitTimeForCounter,
  emitCounterStatesForCounter,
};
