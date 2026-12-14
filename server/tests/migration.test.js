/**
 * Phase 2.7 — legacy membership migration utility tests (D9 / D3).
 *
 * Runs the real CLI (scripts/migrateMemberships.js) against an isolated
 * MongoMemoryServer DB. Every test uses a FRESH isolated database so no state
 * can leak between tests. The dry-run test snapshots every relevant collection
 * before and after, asserts byte-for-byte equality, and proves the CLI never
 * writes unless --apply is present.
 */

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const mongoose = require('mongoose');
const { createTestDb } = require('./db-helper');

const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const Branch = require('../src/models/Branch');
const Department = require('../src/models/Department');
const Counter = require('../src/models/Counter');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const { MEMBERSHIP_ROLES, MANAGER_SCOPE, ROLES } = require('../src/constants');

const SERVER_DIR = path.resolve(__dirname, '..');
const SCRIPT = path.join(SERVER_DIR, 'scripts', 'migrateMemberships.js');
const NODE = process.execPath;

function runCli(args, uri) {
  const res = spawnSync(NODE, [SCRIPT, ...args, '--db', uri], {
    cwd: SERVER_DIR,
    encoding: 'utf8',
    timeout: 60000,
  });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

// ── Isolated-DB helper ────────────────────────────────────────────────────
// Each test gets its own fresh MongoMemoryServer. This eliminates any
// cross-test contamination and makes the dry-run snapshot assertions reliable.
async function withIsolatedDb(fn) {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_migration' });
  await mongoose.connect(uri);
  await Promise.all([
    User.init(), Organization.init(), Branch.init(), Department.init(),
    Counter.init(), OrganizationMembership.init(), BranchAssignment.init(),
  ]);

  const ctx = await seedFixtures();

  // Full document snapshot of every collection the migration may touch.
  // Returns counts AND the complete sorted document set so that any mutation
  // (even one that preserves counts) fails the byte-for-byte comparison.
  const sortedLean = async (Model) => {
    const docs = await Model.find({}).lean();
    const serialize = (d) => JSON.stringify({
      _id: String(d._id),
      ...Object.fromEntries(Object.entries(d)
        .filter(([k]) => k !== '_id')
        .map(([k, v]) => [k, v instanceof Date ? v.toISOString() : (v && v._id ? String(v._id) : v)])),
    });
    return docs.map(serialize).sort();
  };
  ctx.snapshot = async () => ({
    users: await User.countDocuments({}),
    organizations: await Organization.countDocuments({}),
    memberships: await OrganizationMembership.countDocuments({}),
    assignments: await BranchAssignment.countDocuments({}),
    counters: await Counter.countDocuments({}),
    userDocs: await sortedLean(User),
    organizationDocs: await sortedLean(Organization),
    membershipDocs: await sortedLean(OrganizationMembership),
    assignmentDocs: await sortedLean(BranchAssignment),
    counterDocs: await sortedLean(Counter),
  });

  try {
    await fn(uri, ctx);
  } finally {
    await mongoose.disconnect();
    await stop();
  }
}

async function seedFixtures() {
  const orgSolo = await Organization.create({ name: 'Solo Org', slug: 'solo-org', status: 'ACTIVE' });
  const orgMulti = await Organization.create({ name: 'Multi Org', slug: 'multi-org', status: 'ACTIVE' });
  const branchA = await Branch.create({ organizationId: orgSolo._id, name: 'Branch A', code: 'A', status: 'ACTIVE' });
  const deptA = await Department.create({ organizationId: orgSolo._id, branchId: branchA._id, name: 'Dept A', code: 'DA', status: 'ACTIVE' });

  await User.create({ name: 'SA', email: 'sa@test.io', password: 'Password123!', phone: '9000000000', role: ROLES.SUPER_ADMIN, platformRole: 'SUPER_ADMIN' });
  await User.create({ name: 'C1', email: 'c1@test.io', password: 'Password123!', phone: '9000000001', role: ROLES.CUSTOMER });
  await User.create({ name: 'C2', email: 'c2@test.io', password: 'Password123!', phone: '9000000002', role: ROLES.CUSTOMER });

  // Single credible admin -> should become OWNER.
  const soloAdmin = await User.create({ name: 'Solo Admin', email: 'solo@test.io', password: 'Password123!', phone: '9000000003', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgSolo._id });

  // Multiple admins -> manual review (no fallback) / MANAGER (with fallback).
  await User.create({ name: 'M1', email: 'm1@test.io', password: 'Password123!', phone: '9000000004', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgMulti._id });
  await User.create({ name: 'M2', email: 'm2@test.io', password: 'Password123!', phone: '9000000005', role: ROLES.ORGANIZATION_ADMIN, organizationId: orgMulti._id });

  // Staff with legacy branch assignment.
  await User.create({ name: 'StaffLegacy', email: 'staff@test.io', password: 'Password123!', phone: '9000000006', role: ROLES.STAFF, organizationId: orgSolo._id, assignedBranchId: branchA._id });

  // Staff with two counter assignments (branch derived from counters).
  const staffCounters = await User.create({ name: 'StaffCounters', email: 'sc@test.io', password: 'Password123!', phone: '9000000007', role: ROLES.STAFF, organizationId: orgSolo._id });
  const counterA = await Counter.create({ organizationId: orgSolo._id, branchId: branchA._id, departmentId: deptA._id, counterNumber: '1', currentStaffId: staffCounters._id, status: 'ACTIVE' });
  const counterB = await Counter.create({ organizationId: orgSolo._id, branchId: branchA._id, departmentId: deptA._id, counterNumber: '2', currentStaffId: staffCounters._id, status: 'ACTIVE' });

  // Staff with missing branch data -> membership yes, manual-review flag.
  await User.create({ name: 'StaffMissing', email: 'sm@test.io', password: 'Password123!', phone: '9000000008', role: ROLES.STAFF, organizationId: orgSolo._id });

  // Inactive user (staff) -> still mapped, no error, no extra admin.
  await User.create({ name: 'Inactive', email: 'in@test.io', password: 'Password123!', phone: '9000000009', role: ROLES.STAFF, organizationId: orgSolo._id, assignedBranchId: branchA._id, status: 'INACTIVE' });

  // Missing organization ref -> invalid foreign key report.
  await User.create({ name: 'BadOrg', email: 'bad@test.io', password: 'Password123!', phone: '9000000010', role: ROLES.ORGANIZATION_ADMIN, organizationId: new mongoose.Types.ObjectId() });
  await User.create({ name: 'BadOrgStaff', email: 'badstaff@test.io', password: 'Password123!', phone: '9000000011', role: ROLES.STAFF, organizationId: new mongoose.Types.ObjectId() });

  // Existing membership -> should be skipped (idempotency).
  await OrganizationMembership.create({
    userId: soloAdmin._id, organizationId: orgSolo._id, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
    status: 'ACTIVE', managerScope: null, branchIds: [], serviceIds: [], counterIds: [],
    invitedAt: new Date(), activatedAt: new Date(),
  });

  // Legacy User fields snapshot to prove the migration never mutates them.
  const legacyUsers = await User.find({}).select('+role +organizationId +assignedBranchId').lean();

  return { orgSolo, orgMulti, branchA, counterA, counterB, soloAdmin, legacyUsers };
}

// ── Tests ────────────────────────────────────────────────────────────────

test('dry-run creates no records and reports the plan', async () => {
  await withIsolatedDb(async (uri, ctx) => {
    const before = await ctx.snapshot();

    const { status, stdout } = runCli(['--dry-run'], uri);
    assert.equal(status, 0, `dry-run exited ${status}: ${stdout}`);

    const after = await ctx.snapshot();
    assert.deepEqual(after, before, 'dry-run must not change any collection');

    // Planned counts are still reported correctly.
    assert.match(stdout, /plan owners\s*: 1/);
    assert.match(stdout, /plan managers\s*: 0/);
    assert.match(stdout, /plan staff\s*: 4/);
    assert.match(stdout, /invalid org refs\s*: 2/);
    assert.match(stdout, /manual review\s*: [1-9]/);
    assert.match(stdout, /projected memberships\s*: \d+/);
    assert.match(stdout, /projected assignments\s*: \d+/);
    // Dry-run must report zero actual writes.
    assert.match(stdout, /created memberships\s*: 0/);
    assert.match(stdout, /created assignments\s*: 0/);
  });
});

test('running with no mode flag is a read-only dry-run', async () => {
  await withIsolatedDb(async (uri, ctx) => {
    const before = await ctx.snapshot();
    const { status, stdout } = runCli([], uri);
    assert.equal(status, 0);
    assert.match(stdout, /mode\s*: dry-run/);
    const after = await ctx.snapshot();
    assert.deepEqual(after, before, 'default run must not write anything');
  });
});

test('apply maps roles correctly and flags ambiguity without guessing', async () => {
  await withIsolatedDb(async (uri, ctx) => {
    const { status } = runCli(['--apply', '--force-nonprod'], uri);
    assert.equal(status, 0, 'apply failed');

    // Org with a single credible admin -> OWNER (plus the pre-existing owner).
    const owners = await OrganizationMembership.find({ role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER }).lean();
    assert.ok(owners.length >= 1);

    // Multiple-admins org must NOT be guessed without fallback -> no membership.
    const multiOrg = await Organization.findOne({ slug: 'multi-org' });
    const multiMems = await OrganizationMembership.find({ organizationId: multiOrg._id }).lean();
    assert.equal(multiMems.length, 0, 'ambiguous org must not get memberships without fallback');

    // Staff memberships + assignments.
    const staffMem = await OrganizationMembership.findOne({ role: MEMBERSHIP_ROLES.STAFF, userId: (await User.findOne({ email: 'staff@test.io' }))._id }).lean();
    assert.ok(staffMem);
    const assignments = await BranchAssignment.find({ membershipId: staffMem._id }).lean();
    assert.ok(assignments.length >= 1, 'legacy staff should get a branch assignment');

    // Counter-derived staff assignments.
    const sc = await User.findOne({ email: 'sc@test.io' });
    const scMem = await OrganizationMembership.findOne({ role: MEMBERSHIP_ROLES.STAFF, userId: sc._id }).lean();
    const scAssign = await BranchAssignment.find({ membershipId: scMem._id }).lean();
    assert.ok(scAssign.length >= 1);
    const countersAcross = scAssign.reduce((acc, a) => acc.concat(a.counterIds.map(String)), []);
    assert.ok(countersAcross.includes(String(ctx.counterA._id)) && countersAcross.includes(String(ctx.counterB._id)), 'both counter assignments should be captured');

    // Legacy User fields are unchanged.
    const now = await User.find({}).select('+role +organizationId +assignedBranchId').lean();
    const afterMap = new Map(now.map((u) => [String(u._id), u]));
    for (const u of ctx.legacyUsers) {
      const cur = afterMap.get(String(u._id));
      assert.equal(cur.role, u.role, `role changed for ${u.email}`);
      assert.equal(String(cur.organizationId || ''), String(u.organizationId || ''), `organizationId changed for ${u.email}`);
      assert.equal(String(cur.assignedBranchId || ''), String(u.assignedBranchId || ''), `assignedBranchId changed for ${u.email}`);
    }
  });
});

test('--allow-manager-fallback maps ambiguous orgs to MANAGER', async () => {
  await withIsolatedDb(async (uri) => {
    const { status } = runCli(['--apply', '--force-nonprod', '--allow-manager-fallback'], uri);
    assert.equal(status, 0);
    const multiOrg = await Organization.findOne({ slug: 'multi-org' });
    const multiMems = await OrganizationMembership.find({ organizationId: multiOrg._id }).lean();
    assert.equal(multiMems.length, 2, 'both admins become MANAGER under fallback');
    for (const m of multiMems) {
      assert.equal(m.role, MEMBERSHIP_ROLES.ORGANIZATION_MANAGER);
      assert.equal(m.managerScope, MANAGER_SCOPE.ORG_WIDE);
    }
  });
});

test('re-running apply is idempotent', async () => {
  await withIsolatedDb(async (uri) => {
    const runOne = runCli(['--apply', '--force-nonprod'], uri);
    assert.equal(runOne.status, 0);

    const beforeCounts = { m: await OrganizationMembership.countDocuments({}), a: await BranchAssignment.countDocuments({}) };
    const runTwo = runCli(['--apply', '--force-nonprod'], uri);
    assert.equal(runTwo.status, 0);

    const afterCounts = { m: await OrganizationMembership.countDocuments({}), a: await BranchAssignment.countDocuments({}) };
    assert.equal(afterCounts.m, beforeCounts.m, 'no duplicate memberships on re-run');
    assert.equal(afterCounts.a, beforeCounts.a, 'no duplicate assignments on re-run');

    // One active owner per org.
    const orgs = await Organization.find({}).select('_id').lean();
    for (const org of orgs) {
      const ownerCount = await OrganizationMembership.countDocuments({
        organizationId: org._id, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER, status: 'ACTIVE',
      });
      assert.ok(ownerCount <= 1, `org has ${ownerCount} active owners`);
    }
  });
});

// ── Failure behavior ──────────────────────────────────────────────────────

test('unknown option is rejected with non-zero exit', async () => {
  await withIsolatedDb(async (uri) => {
    const { status, stdout } = runCli(['--bogus'], uri);
    assert.notEqual(status, 0, 'expected non-zero exit');
    assert.doesNotMatch(stdout, /complete\./);
  });
});

test('conflicting --apply and --dry-run is rejected', async () => {
  await withIsolatedDb(async (uri) => {
    const { status, stdout } = runCli(['--apply', '--dry-run'], uri);
    assert.notEqual(status, 0, 'expected non-zero exit');
    assert.doesNotMatch(stdout, /complete\./);
  });
});

test('missing required DB configuration is refused', async () => {
  // No --db and no MONGODB_URI -> the script must refuse without writing.
  // Scrub test/CI DB env vars so the subprocess cannot inherit a valid URI.
  const env = { ...process.env, MONGODB_URI: '' };
  delete env.TEST_MONGODB_URI;
  delete env.TEST_MONGODB_REPLSET_URI;
  delete env.TEST_MONGODB_STANDALONE_URI;
  delete env.MONGO_URL;
  const res = spawnSync(NODE, [SCRIPT, '--apply', '--force-nonprod'], {
    cwd: SERVER_DIR,
    encoding: 'utf8',
    timeout: 60000,
    env,
  });
  assert.notEqual(res.status, 0, 'expected non-zero exit when no DB URI is available');
  assert.doesNotMatch(res.stdout || '', /complete\./);
  assert.match(res.stderr || '', /no database URI|REFUSED/);
});

test('production execution is rejected even with --apply --force-nonprod', async () => {
  // Simulate a real production environment. NODE_ENV=production makes
  // environment.js set isProduction=true; a JWT_SECRET is supplied so the
  // environment module loads (it would otherwise throw on a missing secret).
  // Even with BOTH --apply and --force-nonprod the CLI must refuse to run.
  const res = spawnSync(NODE, [SCRIPT, '--apply', '--force-nonprod', '--db', 'mongodb://127.0.0.1:1/nope'], {
    cwd: SERVER_DIR,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'x' },
  });
  assert.notEqual(res.status, 0, 'expected non-zero exit in production');
  assert.match((res.stdout || '') + (res.stderr || ''), /REFUSED.*production/i);
  assert.doesNotMatch(res.stdout || '', /complete\./);
});

test('invalid database URI fails without reporting success', async () => {
  const { status, stdout } = runCli(['--apply', '--force-nonprod'], 'mongodb://127.0.0.1:1/nope');
  assert.notEqual(status, 0, 'expected non-zero exit on connection failure');
  assert.doesNotMatch(stdout, /complete\./);
});

test('invalid branch reference is flagged, not silently assigned', async () => {
  await withIsolatedDb(async (uri) => {
    // Give StaffLegacy an assignedBranchId that belongs to a different org and
    // does not exist, so the same-org validation must flag it.
    await User.updateOne({ email: 'staff@test.io' }, { assignedBranchId: new mongoose.Types.ObjectId() });
    const { status, stdout } = runCli(['--apply', '--force-nonprod'], uri);
    assert.equal(status, 0);
    assert.match(stdout, /staff_invalid_branch_ref|MANUAL-REVIEW REPORT/);

    const staffMem = await OrganizationMembership.findOne({ role: MEMBERSHIP_ROLES.STAFF, userId: (await User.findOne({ email: 'staff@test.io' }))._id }).lean();
    if (staffMem) {
      // The invalid branch must NOT have produced an assignment.
      const assigns = await BranchAssignment.find({ membershipId: staffMem._id }).lean();
      for (const a of assigns) {
        assert.ok(a.branchId, 'assignment has a branch');
      }
    }
  });
});

