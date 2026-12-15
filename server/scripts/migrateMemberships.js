#!/usr/bin/env node
/**
 * Phase 2.7 — Idempotent legacy membership backfill (D9 / D3).
 *
 * Maps legacy User.role / organizationId / assignedBranchId into the new
 * membership model WITHOUT modifying legacy User fields and WITHOUT guessing
 * ownership.
 *
 * Safety model:
 *   - The DEFAULT mode is DRY-RUN. The script NEVER writes to the database
 *     unless --apply is explicitly present.
 *   - Both persistence helpers receive an explicit execution context and refuse
 *     to write unless that context enables apply mode. This is a
 *     defense-in-depth guard independent of any top-level conditional.
 *   - Production is refused (unless --force-nonprod, which must never be used
 *     against a protected/production database).
 *
 * Legacy mapping (frozen D9.2.1 / D3):
 *   - SUPER_ADMIN   -> platform only; no membership. Preserved.
 *   - CUSTOMER      -> platform USER; no membership. Preserved.
 *   - ORGANIZATION_ADMIN:
 *       * exactly one credible admin for the org -> ORGANIZATION_OWNER membership.
 *       * multiple / ambiguous admins -> flagged for manual review. A MANAGER
 *         membership is created ONLY when --allow-manager-fallback is passed
 *         (never guessed by default).
 *   - STAFF         -> STAFF membership + BranchAssignment(s) derived from
 *         assignedBranchId and from Counter.currentStaffId rows, for the SAME
 *         organization only. Invalid/mismatched branch refs are flagged.
 *
 * Usage:
 *   node scripts/migrateMemberships.js [options]
 *
 * Options:
 *   --dry-run                   Infer + report only; create nothing. (default)
 *   --apply                     Actually write memberships/assignments.
 *   --allow-manager-fallback    For ambiguous orgs create ORG_WIDE MANAGER
 *                               memberships instead of leaving them unmapped.
 *   --db <uri>                  Override MONGODB_URI (one of --db or MONGODB_URI is required).
 *   --report <path>             Write the manual-review report JSON to <path>.
 *   --force-nonprod             Bypass the production guard (never in prod).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const Branch = require('../src/models/Branch');
const Counter = require('../src/models/Counter');
const {
  MEMBERSHIP_ROLES,
  MEMBERSHIP_STATUS,
  BRANCH_ASSIGNMENT_STATUS,
  MANAGER_SCOPE,
  ROLES,
} = require('../src/constants');

// Lock helper for apply mode (atomic wx flag prevents TOCTOU race)
const LOCK_PATH = path.join(__dirname, '.migration.lock');
function acquireLock() {
  try {
    fs.writeFileSync(LOCK_PATH, String(process.pid), { flag: 'wx' });
  } catch (err) {
    if (err && err.code === 'EEXIST') {
      console.error('[migrate] REFUSED: another migration is already running (lock file present).');
      process.exit(3);
    }
    throw err;
  }
}
function releaseLock() {
  try {
    if (fs.existsSync(LOCK_PATH)) fs.unlinkSync(LOCK_PATH);
  } catch (_) {
    // ignore cleanup errors
  }
}

// Modes are explicit and mutually exclusive. The default is DRY-RUN.
function parseArgs(argv) {
  const args = {
    mode: null, // null | 'dry-run' | 'apply'
    db: null,
    report: null,
    allowManagerFallback: false,
    forceNonprod: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--apply') {
      if (args.mode === 'dry-run') throw new Error('Conflicting modes: --apply and --dry-run cannot be combined');
      args.mode = 'apply';
    } else if (a === '--dry-run') {
      if (args.mode === 'apply') throw new Error('Conflicting modes: --apply and --dry-run cannot be combined');
      args.mode = 'dry-run';
    } else if (a === '--allow-manager-fallback') {
      args.allowManagerFallback = true;
    } else if (a === '--force-nonprod') {
      args.forceNonprod = true;
    } else if (a === '--db') {
      args.db = argv[++i];
    } else if (a === '--report') {
      args.report = argv[++i];
    } else if (typeof a === 'string' && a.startsWith('-')) {
      throw new Error(`Unknown option: ${a}`);
    } else {
      throw new Error(`Unexpected positional argument: ${a}`);
    }
  }

  if (!args.mode) args.mode = 'dry-run'; // safe default
  return args;
}

// ── Disposition helpers ───────────────────────────────────────────────────
function adminDisposition(adminCount, allowFallback) {
  if (adminCount === 1) return 'owner';
  if (allowFallback) return 'manager';
  return 'manual_review';
}

// ── Main ──────────────────────────────────────────────────────────────────
async function run(args) {
  // Explicit execution context passed to every persistence helper. Writes are
  // permitted ONLY when mode === 'apply'. This is the single security boundary.
  const exec = { mode: args.mode };
  const isApply = () => exec.mode === 'apply';

  // ── Safety / preflight ───────────────────────────────────────────────
  // Production is ALWAYS rejected regardless of --force-nonprod. The flag is
  // intended only to ignore the default-app-DB heuristic guard below for
  // isolated/local URIs; it must never bypass a real production-environment
  // detection.
  // Refuse production before loading environment.js. This preserves the
  // migration safety boundary even when production configuration is itself
  // invalid (for example, a short JWT secret).
  if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    console.error('[migrate] REFUSED: production environment detected. Use an isolated/staging DB. Aborting.');
    process.exit(3);
  }
  const config = require('../src/config/environment');
  const uri = args.db || (process.env.MONGODB_URI ? config.MONGODB_URI : null);
  if (!uri) {
    console.error('[migrate] REFUSED: no database URI available (pass --db or set MONGODB_URI).');
    process.exit(3);
  }
  const dbNameMatch = uri.split('?')[0].match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/i);
  const targetDbName = dbNameMatch ? dbNameMatch[1].toLowerCase() : '';
  if (targetDbName === 'production' || targetDbName === 'prod' || /(?:^|[-_])(prod|production)(?:$|[-_])/.test(targetDbName)) {
    console.error(`[migrate] REFUSED: target database "${targetDbName}" appears to be a production database.`);
    process.exit(3);
  }
  if (isApply() && (targetDbName === 'queueless' || targetDbName === '') && !args.forceNonprod) {
    // Heuristic guard against pointing an --apply at the default dev/prod DB.
    console.error('[migrate] REFUSED: target URI looks like the default app database.');
    console.error('          Pass an explicit --db <isolated-uri> to apply, or use --dry-run.');
    process.exit(3);
  }

  if (isApply()) {
    acquireLock();
    const onSig = () => { releaseLock(); process.exit(130); };
    process.once('SIGINT', onSig);
    process.once('SIGTERM', onSig);
  }

  try {
    const connectOpts = isApply()
      ? { serverSelectionTimeoutMS: 8000 }
      : { serverSelectionTimeoutMS: 8000, autoIndex: false, autoCreate: false };
    await mongoose.connect(uri, connectOpts);
    if (isApply()) {
      await Promise.all([
        User.init(),
        Organization.init(),
        OrganizationMembership.init(),
        BranchAssignment.init(),
        Branch.init(),
        Counter.init(),
      ]);
    }

  // ── Load data ────────────────────────────────────────────────────────
  const users = await User.find({}).select('+role +organizationId +assignedBranchId +platformRole').lean();
  const orgs = await Organization.find({}).select('_id name status').lean();
  const orgMap = new Map(orgs.map((o) => [String(o._id), o]));
  const branches = await Branch.find({}).select('_id organizationId').lean();
  const branchOrgMap = new Map(branches.map((b) => [String(b._id), String(b.organizationId)]));

  // Group legacy ORG_ADMINs by org and collate staff.
  const adminsByOrg = new Map();
  const staff = [];
  const superAdmins = [];
  const customers = [];
  const noOrg = [];

  for (const u of users) {
    const isPlatformAdmin = u.platformRole === 'SUPER_ADMIN' || u.role === ROLES.SUPER_ADMIN;
    if (isPlatformAdmin) { superAdmins.push(u); continue; }
    if (u.role === ROLES.CUSTOMER) { customers.push(u); continue; }
    if (!u.organizationId) { noOrg.push(u); continue; }
    if (u.role === ROLES.ORGANIZATION_ADMIN) {
      const key = String(u.organizationId);
      if (!adminsByOrg.has(key)) adminsByOrg.set(key, []);
      adminsByOrg.get(key).push(u);
    } else if (u.role === ROLES.STAFF) {
      staff.push(u);
    }
  }

  // ── Plan ─────────────────────────────────────────────────────────────
  const report = []; // manual-review report
  const planOwners = [];
  const planManagers = [];
  const invalidOrgUsers = [];

  for (const [orgId, admins] of adminsByOrg) {
    const org = orgMap.get(orgId);
    if (!org) {
      for (const u of admins) invalidOrgUsers.push({ user: u, orgId });
      continue;
    }
    const disp = adminDisposition(admins.length, args.allowManagerFallback);
    if (disp === 'owner') {
      planOwners.push({ user: admins[0], org });
    } else if (disp === 'manager') {
      for (const u of admins) planManagers.push({ user: u, org });
      report.push({
        organizationId: orgId,
        organizationName: org.name,
        reason: 'multiple_legacy_admins',
        suggestedAction: 'ORG_WIDE MANAGER (created via fallback policy)',
        affectedUsers: admins.map((u) => u.email),
      });
    } else {
      report.push({
        organizationId: orgId,
        organizationName: org.name,
        reason: 'ambiguous_ownership_multiple_admins',
        suggestedAction: 'manual_review_required',
        affectedUsers: admins.map((u) => u.email),
      });
    }
  }

  const planStaff = staff.map((u) => {
    const org = orgMap.get(String(u.organizationId));
    if (!org) {
      invalidOrgUsers.push({ user: u, orgId: String(u.organizationId) });
      return null;
    }
    return { user: u, org };
  }).filter(Boolean);

  // Existing memberships (idempotency).
  const existingMemberships = await OrganizationMembership.find({})
    .select('userId organizationId role status')
    .lean();
  const existingKey = new Set(existingMemberships.map((m) => `${String(m.userId)}:${String(m.organizationId)}:${m.role}`));

  // Counter-derived assignments for staff (same-org only, branch validated).
  const counterAssignments = new Map(); // userId -> [{branchId, organizationId, serviceIds[], counterIds[]}]
  if (planStaff.length) {
    const staffIds = planStaff.map((s) => s.user._id);
    const counters = await Counter.find({ currentStaffId: { $in: staffIds } }).lean();
    for (const c of counters) {
      const userId = String(c.currentStaffId);
      const orgId = String(c.organizationId);
      // Ignore counters whose branch belongs to a different org (unsafe to map).
      if (branchOrgMap.get(String(c.branchId)) !== orgId) continue;
      if (!counterAssignments.has(userId)) counterAssignments.set(userId, []);
      const arr = counterAssignments.get(userId);
      let found = arr.find((x) => String(x.branchId) === String(c.branchId) && String(x.organizationId) === orgId);
      if (!found) {
        found = { branchId: c.branchId, organizationId: orgId, serviceIds: [], counterIds: [] };
        arr.push(found);
      }
      found.counterIds.push(c._id);
      for (const sid of c.supportedServiceIds || []) found.serviceIds.push(sid);
    }
  }

  // ── Tally for before/after counts ────────────────────────────────────
  const beforeCounts = {
    memberships: existingMemberships.length,
    assignments: await BranchAssignment.countDocuments({}),
  };
  const actualAfterCounts = { memberships: beforeCounts.memberships, assignments: beforeCounts.assignments };
  const actualCreated = { memberships: 0, assignments: 0 };
  const projected = { memberships: 0, assignments: 0 };
  const skippedExisting = [];

  // ── Persist boundary ──────────────────────────────────────────────────
  // IMPORTANT: these two functions are the central persistence boundary. They
  // receive the explicit execution context and refuse to write unless apply
  // mode is enabled. Never circumvent this guard.
  const writeMembership = async (ctx, { userId, org, role, scope, branchIds }) => {
    const key = `${userId}:${String(org._id)}:${role}`;
    if (existingKey.has(key)) { skippedExisting.push(key); return null; }
    const doc = {
      userId,
      organizationId: org._id,
      role,
      status: MEMBERSHIP_STATUS.ACTIVE,
      managerScope: scope || null,
      branchIds: branchIds || [],
      serviceIds: [],
      counterIds: [],
      invitedBy: null,
      invitedAt: new Date(),
      activatedAt: new Date(),
    };
    if (ctx.mode !== 'apply') return doc; // planning only — never persist
    await OrganizationMembership.create(doc);
    actualAfterCounts.memberships += 1;
    actualCreated.memberships += 1;
    return doc;
  };

  const writeAssignment = async (ctx, { membershipId, organizationId, branchId, serviceIds, counterIds, assignedBy }) => {
    const doc = {
      membershipId,
      organizationId,
      branchId,
      serviceIds: serviceIds || [],
      counterIds: counterIds || [],
      status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
      assignedBy: assignedBy || null,
      assignedAt: new Date(),
    };
    if (ctx.mode !== 'apply') return doc; // planning only — never persist
    await BranchAssignment.create(doc);
    actualAfterCounts.assignments += 1;
    actualCreated.assignments += 1;
    return doc;
  };

  for (const p of planOwners) {
    const membership = await writeMembership(exec, {
      userId: p.user._id, org: p.org, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    });
    if (membership) projected.memberships += 1;
  }
  for (const p of planManagers) {
    const membership = await writeMembership(exec, {
      userId: p.user._id, org: p.org, role: MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
      scope: MANAGER_SCOPE.ORG_WIDE,
    });
    if (membership) projected.memberships += 1;
  }
  for (const p of planStaff) {
    const orgId = String(p.org._id);
    const membership = await writeMembership(exec, {
      userId: p.user._id, org: p.org, role: MEMBERSHIP_ROLES.STAFF,
    });
    if (membership) projected.memberships += 1;

    // Legacy assignedBranchId -> validate same-org branch existence.
    const fromLegacy = [];
    if (p.user.assignedBranchId) {
      const bId = String(p.user.assignedBranchId);
      if (branchOrgMap.get(bId) === orgId) {
        fromLegacy.push({ branchId: p.user.assignedBranchId, serviceIds: [], counterIds: [] });
      } else {
        report.push({
          organizationId: orgId, organizationName: p.org.name,
          reason: 'staff_invalid_branch_ref', suggestedAction: 'manual_review_required',
          affectedUsers: [p.user.email],
          detail: `assignedBranchId ${bId} not found in organization`,
        });
      }
    }

    const fromCounters = (counterAssignments.get(String(p.user._id)) || [])
      .filter((a) => String(a.organizationId) === orgId);
    const combined = [...fromLegacy];
    for (const a of fromCounters) {
      const exists = combined.some((x) => String(x.branchId) === String(a.branchId));
      if (!exists) combined.push(a);
    }
    if (!combined.length) {
      report.push({
        organizationId: orgId, organizationName: p.org.name,
        reason: 'staff_missing_branch_mapping', suggestedAction: 'manual_review_required',
        affectedUsers: [p.user.email],
      });
    }

    // Resolve membershipId (created or existing).
    let mId = membership && membership._id;
    if (!mId && isApply()) {
      const m = await OrganizationMembership.findOne({
        userId: p.user._id, organizationId: p.org._id, role: MEMBERSHIP_ROLES.STAFF,
      }).lean();
      mId = m && m._id;
    }
    if (mId || !isApply()) {
      for (const a of combined) {
        if (isApply()) {
          const existsAssignment = await BranchAssignment.exists({ membershipId: mId, branchId: a.branchId });
          if (existsAssignment) continue;
        }
        projected.assignments += 1;
        if (isApply()) {
          await writeAssignment(exec, {
            membershipId: mId, organizationId: orgId, branchId: a.branchId,
            serviceIds: a.serviceIds, counterIds: a.counterIds, assignedBy: p.user._id,
          });
        }
      }
    }
  }

  for (const bad of invalidOrgUsers) {
    report.push({
      organizationId: bad.orgId, organizationName: '(missing)',
      reason: 'invalid_foreign_key_org_missing', suggestedAction: 'manual_review_required',
      affectedUsers: [bad.user.email],
    });
  }

  // ── Checksum & MigrationRun record ───────────────────────────────────
  const summary = {
    mode: exec.mode,
    allowManagerFallback: args.allowManagerFallback,
    usersTotal: users.length,
    superAdmins: superAdmins.length,
    customers: customers.length,
    noOrg: noOrg.length,
    ownersPlanned: planOwners.length,
    managersPlanned: planManagers.length,
    staffPlanned: planStaff.length,
    invalidOrgUsers: invalidOrgUsers.length,
    manualReviewEntries: report.length,
    skippedExistingMemberships: skippedExisting.length,
    createdMemberships: actualCreated.memberships,
    createdAssignments: actualCreated.assignments,
    projectedMemberships: projected.memberships,
    projectedAssignments: projected.assignments,
    before: beforeCounts,
    after: actualAfterCounts,
  };
  const checksum = crypto.createHash('sha256').update(JSON.stringify({ summary, report })).digest('hex');
  const runId = crypto.randomUUID();

  if (isApply()) {
    // Execution identifier so runs can be audited.
    const MigrationRun = mongoose.models.MigrationRun || mongoose.model('MigrationRun', new mongoose.Schema({
      runId: String, executedAt: Date, mode: String, checksum: String, summary: Object, report: Array,
    }, { timestamps: true }));
    await MigrationRun.create({ runId, executedAt: new Date(), mode: 'apply', checksum, summary, report });
  }

  // ── Report output ────────────────────────────────────────────────────
  console.log('\n=== QueueLess membership backfill ===');
  console.log(`runId          : ${runId}`);
  console.log(`mode           : ${summary.mode}`);
  console.log(`checksum       : ${checksum}`);
  console.log(`users total     : ${summary.usersTotal}`);
  console.log(`  super admins  : ${summary.superAdmins}`);
  console.log(`  customers      : ${summary.customers}`);
  console.log(`  no org         : ${summary.noOrg}`);
  console.log(`plan owners      : ${summary.ownersPlanned}`);
  console.log(`plan managers    : ${summary.managersPlanned}`);
  console.log(`plan staff       : ${summary.staffPlanned}`);
  console.log(`invalid org refs : ${summary.invalidOrgUsers}`);
  console.log(`manual review     : ${summary.manualReviewEntries}`);
  console.log(`skipped existing  : ${summary.skippedExistingMemberships}`);
  console.log(`created memberships: ${summary.createdMemberships}`);
  console.log(`created assignments: ${summary.createdAssignments}`);
  console.log(`projected memberships: ${summary.projectedMemberships}`);
  console.log(`projected assignments: ${summary.projectedAssignments}`);
  console.log(`before            : memberships=${summary.before.memberships} assignments=${summary.before.assignments}`);
  console.log(`after             : memberships=${summary.after.memberships} assignments=${summary.after.assignments}`);

  if (report.length) {
    console.log('\nMANUAL-REVIEW REPORT:');
    for (const r of report) console.log(`  - [${r.reason}] org=${r.organizationName} (${r.organizationId}) → ${r.suggestedAction} users=${r.affectedUsers.join(', ')}`);
  } else {
    console.log('\nMANUAL-REVIEW REPORT: (none)');
  }

  if (args.report) {
    fs.writeFileSync(path.resolve(args.report), JSON.stringify({ runId, checksum, summary, report }, null, 2));
    console.log(`\nreport written to ${args.report}`);
  }

  await mongoose.disconnect();
  console.log(`\n[migrate] ${summary.mode} complete.`);
  } finally {
    if (isApply()) releaseLock();
  }
}

if (require.main === module) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error('[migrate] invalid arguments:', e.message);
    process.exit(2);
  }

  run(args).catch((err) => {
    console.error('[migrate] FAILED:', err && err.message ? err.message : err);
    process.exit(1);
  });
}

module.exports = { parseArgs, run, LOCK_PATH };
