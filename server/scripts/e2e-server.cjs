/**
 * Phase 2.7 — Isolated E2E backend bootstrap.
 *
 * Starts a throwaway MongoMemoryServer (never touches production), seeds a
 * known set of test accounts spanning every role, then serves the real app
 * (REST + Socket.IO) on PORT (default 5000; Playwright uses 5055).
 *
 * Safety: this runs under NODE_ENV=test, an isolated in-memory database, a
 * test JWT secret and ENFORCED membership auth. It never connects to any
 * persistent or production database, never runs migrations, and never enables
 * production ENFORCED mode.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'e2e_jwt_secret_queueless_not_for_production';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';
process.env.INVITATION_PREVIEW_ENABLED = 'false';

const http = require('http');
const mongoose = require('mongoose');

const app = require('../src/app');
const { initSocket } = require('../src/config/socket');
const { startSocketAccessSweep, stopSocketAccessSweep } = require('../src/services/socketAccess.service');
const { stopPresenceCleanup } = require('../src/sockets/presenceSocket');
const { createTestDb } = require('../tests/db-helper');
const User = require('../src/models/User');
const Organization = require('../src/models/Organization').Organization;
const Branch = require('../src/models/Branch');
const Service = require('../src/models/Service');
const Counter = require('../src/models/Counter');
const Department = require('../src/models/Department');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, MANAGER_SCOPE, BRANCH_ASSIGNMENT_STATUS } = require('../src/constants');

const PASSWORD = 'Password123!';
const PORT = parseInt(process.env.PORT, 10) || 5000;

let mongoServer = null;
let stopTestDb = null;
let httpServer = null;
let io = null;
let serverReady = false;
let shutdownRequested = false;
let shutdownPromise = null;

async function seed(dbUri) {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(dbUri, { serverSelectionTimeoutMS: 20000 });
  }

  // ── Organization A: Metro Tech Store (legacy demo) ─────────────────────────
  let orgA = await Organization.findOne({ slug: 'metro-tech-store' });
  if (!orgA) {
    orgA = await Organization.create({
      name: 'Metro Tech Store', slug: 'metro-tech-store', industryType: 'RETAIL',
      settings: { allowWalkIns: true, allowAppointments: true, maxAdvanceBookingDays: 7 },
    });
  }
  let branchA = await Branch.findOne({ organizationId: orgA._id, code: 'MAIN' });
  if (!branchA) {
    branchA = await Branch.create({
      organizationId: orgA._id, name: 'Downtown Flagship Branch', code: 'MAIN',
      phone: '+1-555-0199', address: { street: '100 Innovation Way', city: 'Tech City', state: 'CA', zipCode: '94016', country: 'USA' },
    });
  }
  let deptA = await Department.findOne({ branchId: branchA._id, code: 'CSR' });
  if (!deptA) {
    deptA = await Department.create({ organizationId: orgA._id, branchId: branchA._id, name: 'Customer Support & Returns', code: 'CSR' });
  }
  let svcA = await Service.findOne({ branchId: branchA._id, prefix: 'EXP' });
  if (!svcA) {
    svcA = await Service.create({
      organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
      name: 'Express Check-In & Pickup', prefix: 'EXP', estimatedDurationMin: 5, status: 'ACTIVE',
    });
  }
  let counterA = await Counter.findOne({ branchId: branchA._id, counterNumber: 'Counter 1' });
  if (!counterA) {
    counterA = await Counter.create({
      organizationId: orgA._id, branchId: branchA._id, departmentId: deptA._id,
      counterNumber: 'Counter 1', supportedServiceIds: [svcA._id], status: 'ACTIVE',
    });
  }

  // ── Organization B: Acme Services (membership-gated roles) ────────────────
  let orgB = await Organization.findOne({ slug: 'acme-services' });
  if (!orgB) {
    orgB = await Organization.create({
      name: 'Acme Services', slug: 'acme-services', industryType: 'SERVICE_CENTER',
      settings: { allowWalkIns: true, allowAppointments: true, maxAdvanceBookingDays: 7 },
    });
  }
  let branchB1 = await Branch.findOne({ organizationId: orgB._id, code: 'NORTH' });
  if (!branchB1) {
    branchB1 = await Branch.create({
      organizationId: orgB._id, name: 'North Service Branch', code: 'NORTH',
      phone: '+1-555-0101', address: { street: '11 North Rd', city: 'Acmetown', state: 'CA', zipCode: '90001', country: 'USA' },
    });
  }
  branchB1.operatingHours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    openTime: '00:00',
    closeTime: '23:59',
    isOpen: true,
  }));
  await branchB1.save();
  let branchB2 = await Branch.findOne({ organizationId: orgB._id, code: 'SOUTH' });
  if (!branchB2) {
    branchB2 = await Branch.create({
      organizationId: orgB._id, name: 'South Service Branch', code: 'SOUTH',
      phone: '+1-555-0102', address: { street: '22 South Rd', city: 'Acmetown', state: 'CA', zipCode: '90002', country: 'USA' },
    });
  }
  let deptB = await Department.findOne({ branchId: branchB1._id, code: 'GEN' });
  if (!deptB) {
    deptB = await Department.create({ organizationId: orgB._id, branchId: branchB1._id, name: 'General Services', code: 'GEN' });
  }
  let svcB = await Service.findOne({ branchId: branchB1._id, prefix: 'SRV' });
  if (!svcB) {
    svcB = await Service.create({
      organizationId: orgB._id, branchId: branchB1._id, departmentId: deptB._id,
      name: 'General Service', prefix: 'SRV', estimatedDurationMin: 10, bufferTimeMin: 2, status: 'ACTIVE',
    });
  }
  let counterB = await Counter.findOne({ branchId: branchB1._id, counterNumber: 'Counter A' });
  if (!counterB) {
    counterB = await Counter.create({
      organizationId: orgB._id, branchId: branchB1._id, departmentId: deptB._id,
      counterNumber: 'Counter A', supportedServiceIds: [svcB._id], status: 'ACTIVE',
    });
  }

  // ── Organization C: Rival Co (for cross-tenant denial) ────────────────────
  let orgC = await Organization.findOne({ slug: 'rival-co' });
  if (!orgC) {
    orgC = await Organization.create({
      name: 'Rival Co', slug: 'rival-co', industryType: 'SERVICE_CENTER',
      settings: { allowWalkIns: true, allowAppointments: true, maxAdvanceBookingDays: 5 },
    });
  }

  const upsertUser = async ({ name, email, role, organizationId, assignedBranchId }) => {
    let u = await User.findOne({ email });
    if (!u) {
      u = await User.create({ name, email, password: PASSWORD, phone: '+15550000', role, organizationId, assignedBranchId: assignedBranchId || null, status: 'ACTIVE' });
    }
    return u;
  };
  const upsertMembership = async ({ user, organization, role, status = MEMBERSHIP_STATUS.ACTIVE, managerScope = null, branchIds = [] }) => {
    let m = await OrganizationMembership.findOne({ userId: user._id, organizationId: organization._id });
    if (!m) {
      m = await OrganizationMembership.create({ userId: user._id, organizationId: organization._id, role, status, managerScope, branchIds, activatedAt: new Date() });
    }
    return m;
  };
  const upsertAssignment = async ({ membership, organization, branch, counterIds = [], validUntil = null }) => {
    const existing = await BranchAssignment.findOne({ membershipId: membership._id, branchId: branch._id });
    if (!existing) {
      await BranchAssignment.create({
        membershipId: membership._id, organizationId: organization._id, branchId: branch._id,
        counterIds, status: BRANCH_ASSIGNMENT_STATUS.ACTIVE, assignedAt: new Date(), validUntil,
      });
    }
  };

  // 1. Super Admin
  await upsertUser({ name: 'System Root', email: 'root@queueless.com', role: ROLES.SUPER_ADMIN, organizationId: null });

  // 2. Organization Owner (Acme)
  const owner = await upsertUser({ name: 'Owner One', email: 'owner@acme.test', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgB._id });
  await upsertMembership({ user: owner, organization: orgB, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER });

  // 3. ORG_WIDE Manager
  const mgrWide = await upsertUser({ name: 'Manager Wide', email: 'manager.wide@acme.test', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgB._id });
  await upsertMembership({ user: mgrWide, organization: orgB, role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER, managerScope: MANAGER_SCOPE.ORG_WIDE });

  // 4. SELECTED_BRANCHES Manager (North only)
  const mgrBranch = await upsertUser({ name: 'Manager Branch', email: 'manager.north@acme.test', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgB._id });
  const membershipMgrBranch = await upsertMembership({ user: mgrBranch, organization: orgB, role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER, managerScope: MANAGER_SCOPE.SELECTED_BRANCHES, branchIds: [branchB1._id] });
  await upsertAssignment({ membership: membershipMgrBranch, organization: orgB, branch: branchB1 });

  // 5. Branch Manager (North)
  const bmgr = await upsertUser({ name: 'Branch Manager North', email: 'branch.manager@acme.test', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgB._id, assignedBranchId: branchB1._id });
  const membershipBmgr = await upsertMembership({ user: bmgr, organization: orgB, role: MEMBERSHIP_ROLES.BRANCH_MANAGER });
  await upsertAssignment({ membership: membershipBmgr, organization: orgB, branch: branchB1, counterIds: [counterB._id] });

  // 6. Staff (Acme North counter + legacy Metro staff)
  const staff = await upsertUser({ name: 'Staff One', email: 'staff@acme.test', role: ROLES.STAFF, organizationId: orgB._id, assignedBranchId: branchB1._id });
  const membershipStaff = await upsertMembership({ user: staff, organization: orgB, role: MEMBERSHIP_ROLES.STAFF });
  await upsertAssignment({ membership: membershipStaff, organization: orgB, branch: branchB1, counterIds: [counterB._id] });

  await upsertUser({ name: 'Sarah Connor', email: 'staff@queueless.com', role: ROLES.STAFF, organizationId: orgA._id, assignedBranchId: branchA._id });
  await upsertUser({ name: 'Alex Rivera', email: 'admin@queueless.com', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgA._id });

  // 7. Customers (legacy role) — can browse + track own tickets.
  // Several accounts so each browser journey uses its own identity (no cross-test
  // "already have an active ticket" collisions in the shared isolated DB).
  await upsertUser({ name: 'Customer One', email: 'customer@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Two', email: 'customer2@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Three', email: 'customer3@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Four', email: 'customer4@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Five', email: 'customer5@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Six', email: 'customer6@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Seven', email: 'customer7@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Eight', email: 'customer8@queueless.com', role: ROLES.CUSTOMER, organizationId: null });
  await upsertUser({ name: 'Customer Nine', email: 'customer9@queueless.com', role: ROLES.CUSTOMER, organizationId: null });

  console.log('[E2E] Seeded accounts:');
  console.log('  super:      root@queueless.com         / Password123!');
  console.log('  owner:      owner@acme.test            / Password123!');
  console.log('  mgr-wide:   manager.wide@acme.test     / Password123!');
  console.log('  mgr-north:  manager.north@acme.test    / Password123!');
  console.log('  branch-mgr: branch.manager@acme.test   / Password123!');
  console.log('  staff-acme: staff@acme.test            / Password123!');
  console.log('  staff-legacy: staff@queueless.com      / Password123!');
  console.log('  customer:    customer@queueless.com    / Password123!');
}

async function main() {
  let startupError = null;

  try {
    console.log('[E2E] STAGE db:init start');
    // Support both modes via db-helper:
    // - default: MongoMemoryServer (isolated in-memory database)
    // - TEST_DB_MODE=uri + TEST_MONGODB_URI: external isolated test MongoDB
    //   (e.g. CI service container / local MongoDB when memory server is blocked)
    const { uri: dbUri, stop } = await createTestDb({ dbName: 'queueless_e2e' });
    stopTestDb = stop;
    console.log('[E2E] STAGE db:init ok');
    if (shutdownRequested) return;

    console.log('[E2E] STAGE db:connect start');
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(dbUri, { serverSelectionTimeoutMS: 20000 });
    }
    console.log('[E2E] STAGE db:connect ok');

    console.log('[E2E] STAGE seed:start');
    await seed(dbUri);
    console.log('[E2E] STAGE seed:ok');
    if (shutdownRequested) return;

    console.log('[E2E] STAGE http:init');
    httpServer = http.createServer(app);
    io = initSocket(httpServer);
    startSocketAccessSweep();

    await new Promise((resolve, reject) => {
      const onError = (error) => {
        httpServer.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        resolve();
      };

      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(PORT, '127.0.0.1');
    });
    console.log('[E2E] STAGE http:listening');

    if (shutdownRequested) return;

    serverReady = true;
    console.log(`[E2E] QueueLess test server ready on http://127.0.0.1:${PORT} (NODE_ENV=test, isolated test DB)`);
    console.log('[E2E] READY');
  } catch (error) {
    startupError = error;
    console.error('[E2E] STAGE failed:', error && error.message ? error.message : error);
  } finally {
    if (!serverReady || shutdownRequested) {
      try {
        await shutdown();
      } catch (cleanupError) {
        startupError = startupError
          ? new AggregateError([startupError, cleanupError], 'E2E startup and cleanup failed')
          : cleanupError;
      }
    }
  }

  if (startupError) throw startupError;
}

function shutdown() {
  if (shutdownPromise) return shutdownPromise;

  shutdownPromise = (async () => {
    const errors = [];
    const attemptCleanup = async (cleanup) => {
      try {
        await cleanup();
      } catch (error) {
        errors.push(error);
      }
    };

    await attemptCleanup(stopSocketAccessSweep);
    await attemptCleanup(stopPresenceCleanup);

    if (io) {
      const socketServer = io;
      io = null;
      await attemptCleanup(() => socketServer.disconnectSockets(true));
      await attemptCleanup(() => new Promise((resolve, reject) => {
        socketServer.close((error) => {
          if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
          else resolve();
        });
      }));
    }

    if (httpServer?.listening) {
      await attemptCleanup(() => new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error);
          else resolve();
        });
      }));
    }

    if (stopTestDb) {
      const stopFn = stopTestDb;
      stopTestDb = null;
      await attemptCleanup(() => stopFn());
    } else {
      await attemptCleanup(() => mongoose.disconnect());
    }

    serverReady = false;
    process.removeListener('SIGTERM', handleShutdownSignal);
    process.removeListener('SIGINT', handleShutdownSignal);

    if (errors.length) {
      throw new AggregateError(errors, 'One or more E2E resources failed to close');
    }
  })();

  return shutdownPromise;
}

function handleShutdownSignal() {
  shutdownRequested = true;
  if (serverReady) {
    shutdown().catch((error) => {
      console.error('[E2E] Shutdown failed:', error);
      process.exitCode = 1;
    });
  }
}

if (require.main === module) {
  process.once('SIGTERM', handleShutdownSignal);
  process.once('SIGINT', handleShutdownSignal);
  main().catch(async (error) => {
    console.error('[E2E] Fatal bootstrap or cleanup error:', error);
    try {
      await Promise.race([
        shutdown(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('shutdown timeout')), 10000)),
      ]);
    } catch (cleanupError) {
      console.error('[E2E] Cleanup after fatal error failed:', cleanupError && cleanupError.message ? cleanupError.message : cleanupError);
    }
    process.exit(1);
  });
}

module.exports = { main, shutdown };
