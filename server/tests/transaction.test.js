/**
 * Phase 2.7 — MongoDB transaction + fallback verification.
 *
 * Exercises the actual provisioning and invitation services on two deployment shapes:
 *
 *  1. Replica-set MongoMemoryServer  -> real transactions commit + roll back.
 *  2. Standalone MongoMemoryServer   -> the documented non-transactional
 *     fallback (triggered only by identified unsupported-topology errors).
 *
 * Key safety properties verified:
 *  - On a replica set, an arbitrary application/database error INSIDE the
 *    transaction rolls back ALL writes and is rethrown — it is never treated
 *    as an unsupported-transaction error (no silent fallback).
 *  - On standalone, the fallback completes the intended operation.
 *  - An arbitrary error on standalone propagates to the caller (not swallowed).
 *  - Failed operations do not leave partial (inconsistent) records on the
 *    replica-set path.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { createTestDb, createTestReplSet } = require('./db-helper');

process.env.NODE_ENV = 'test';
process.env.MEMBERSHIP_AUTH_MODE = 'ENFORCED';

const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const BranchAssignment = require('../src/models/BranchAssignment');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const AuditLog = require('../src/models/AuditLog');
const invitationService = require('../src/services/invitation.service');
const provisioningService = require('../src/services/provisioning.service');
const auditService = require('../src/services/audit.service');
const {
  withTransaction,
  isUnsupportedTransactionError,
  TRANSACTION_TIMEOUT_MS,
} = require('../src/utils/transaction');
const {
  ORGANIZATION_LIFECYCLE,
  INVITATION_STATUS,
  MEMBERSHIP_ROLES,
  ROLES,
} = require('../src/constants');

let stopTestDb = null;
let restoreAudit = null;

test.afterEach(async () => {
  const errors = [];
  if (restoreAudit) {
    restoreAudit();
    restoreAudit = null;
  }
  try {
    await mongoose.disconnect();
  } catch (error) {
    errors.push(error);
  }
  if (stopTestDb) {
    const stopFn = stopTestDb;
    stopTestDb = null;
    try {
      await stopFn();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) {
    throw new AggregateError(errors, 'Transaction test cleanup failed');
  }
});

async function initModels() {
  await Promise.all([
    User.init(),
    Organization.init(),
    OrganizationMembership.init(),
    BranchAssignment.init(),
    OrganizationInvitation.init(),
    AuditLog.init(),
  ]);
}

// A single-node replica set must be connected with directConnection=true, and
// we must wait for a primary to be elected before using transactions.
// NOTE: use MongoMemoryReplSet (not MongoMemoryServer with a replSet object —
// that form treats replSet as a string name and never elects a primary).
async function startReplicaSet() {
  const { uri, stop } = await createTestReplSet({ dbName: 'queueless_txn_rs' });
  stopTestDb = stop;
  return uri;
}

async function connectReplicaSet(uri) {
  await mongoose.connect(uri, { directConnection: true, serverSelectionTimeoutMS: 10000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.ok(hello.setName, 'MongoDB endpoint must identify itself as a replica set');
  assert.equal(hello.isWritablePrimary, true, 'replica set must have an elected primary');
}

async function seedAdmin() {
  return User.create({
    name: 'Super Admin',
    email: 'sa.transaction@qa.com',
    password: 'Password123!',
    phone: '9000000000',
    role: ROLES.SUPER_ADMIN,
    platformRole: 'SUPER_ADMIN',
  });
}

// ── Helper: inject an application failure during a transactional DB write ──

function forceAuditError() {
  const original = auditService.recordAudit;
  let calls = 0;
  auditService.recordAudit = async (...args) => {
    calls += 1;
    if (calls === 2) throw new Error('INJECTED_AUDIT_FAILURE');
    return original(...args);
  };
  const restore = () => {
    auditService.recordAudit = original;
  };
  restoreAudit = restore;
  return restore;
}

// ═══════════════════════════════════════════════════════════════════════════
// Replica-set path (real transactions)
// ═══════════════════════════════════════════════════════════════════════════

test('replica-set: successful operation commits all intended writes', async () => {
  const uri = await startReplicaSet();
  await connectReplicaSet(uri);
  await initModels();
  await seedAdmin();

  const res = await invitationService.createOrganizationWithOwner({
    adminUser: await User.findOne({ email: 'sa.transaction@qa.com' }),
    name: 'Tx Org Commit',
    ownerEmail: 'tx.owner@qa.com',
  });

  const org = await Organization.findOne({ name: 'Tx Org Commit' });
  assert.ok(org, 'organization should be created');
  assert.equal(org.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);

  const inv = await OrganizationInvitation.findOne({ organizationId: org._id });
  assert.ok(inv, 'invitation should be created');
  assert.equal(inv.status, INVITATION_STATUS.PENDING);
  assert.ok(res.delivery, 'delivery outcome reported');
});

test('replica-set: organization provisioning commits organization, admin, membership, and audits together', async () => {
  const uri = await startReplicaSet();
  await connectReplicaSet(uri);
  await initModels();
  const admin = await seedAdmin();

  const result = await provisioningService.provisionOrganizationWithAdmin({
    adminUser: admin,
    name: 'Tx Provisioned Org',
    slug: 'tx-provisioned-org',
    adminName: 'Tx Owner',
    adminEmail: 'tx.owner.provisioned@qa.com',
    adminPassword: 'InitialPass123',
  });

  const organization = await Organization.findById(result.organization._id);
  const user = await User.findOne({ email: 'tx.owner.provisioned@qa.com' }).select('+password');
  const membership = await OrganizationMembership.findOne({ userId: user._id });
  assert.equal(organization.status, ORGANIZATION_LIFECYCLE.ONBOARDING);
  assert.equal(user.organizationId.toString(), organization._id.toString());
  assert.notEqual(user.password, 'InitialPass123');
  assert.equal(membership.role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
  assert.equal(membership.status, 'ACTIVE');
  assert.equal(await AuditLog.countDocuments({ organizationId: organization._id }), 2);
});

test('replica-set: provisioning failure rolls back organization, account, membership, and audit writes', async () => {
  const uri = await startReplicaSet();
  await connectReplicaSet(uri);
  await initModels();
  const admin = await seedAdmin();

  const restore = forceAuditError();
  await assert.rejects(
    provisioningService.provisionOrganizationWithAdmin({
      adminUser: admin,
      name: 'Tx Provisioning Rollback',
      slug: 'tx-provisioning-rollback',
      adminName: 'Rollback Owner',
      adminEmail: 'rollback.owner.provisioned@qa.com',
      adminPassword: 'InitialPass123',
    }),
    /INJECTED_AUDIT_FAILURE/
  );
  restore();

  assert.equal(await Organization.countDocuments({ slug: 'tx-provisioning-rollback' }), 0);
  assert.equal(await User.countDocuments({ email: 'rollback.owner.provisioned@qa.com' }), 0);
  assert.equal(await OrganizationMembership.countDocuments({}), 0);
  assert.equal(await AuditLog.countDocuments({}), 0);
});

test('replica-set: arbitrary error rolls back all writes and is rethrown (no silent fallback)', async () => {
  const uri = await startReplicaSet();
  await connectReplicaSet(uri);
  await initModels();
  const admin = await seedAdmin();

  const restore = forceAuditError();
  await assert.rejects(
    invitationService.createOrganizationWithOwner({
      adminUser: admin,
      name: 'Tx Org Rollback',
      ownerEmail: 'rollback.owner@qa.com',
    }),
    /INJECTED_AUDIT_FAILURE/
  );
  restore();

  // The transaction must have rolled back everything: no org, no invitation,
  // no audit records for this org.
  assert.equal(await Organization.countDocuments({ name: 'Tx Org Rollback' }), 0, 'org must be rolled back');
  assert.equal(await OrganizationInvitation.countDocuments({ email: 'rollback.owner@qa.com' }), 0, 'invitation must be rolled back');
  assert.equal(await AuditLog.countDocuments({}), 0, 'no audit records may remain after rollback');

});

test('replica-set: terminated/conflicting acceptance leaves no partial state', async () => {
  const uri = await startReplicaSet();
  await connectReplicaSet(uri);
  await initModels();
  const admin = await seedAdmin();

  // Create org + owner invitation transactionally.
  const { invitation, delivery } = await invitationService.createOrganizationWithOwner({
    adminUser: admin,
    name: 'Tx Org Dup',
    ownerEmail: 'dup.owner@qa.com',
  });
  const token = (delivery.previewUrl || '').split('token=')[1];

  const concurrentAccepts = await Promise.allSettled([
    invitationService.acceptInvitation({ token, registration: { name: 'Dup Owner', password: 'Password123!' } }),
    invitationService.acceptInvitation({ token, registration: { name: 'Dup Owner 2', password: 'Password123!' } }),
  ]);
  assert.equal(concurrentAccepts.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(concurrentAccepts.filter((result) => result.status === 'rejected').length, 1);

  const org = await Organization.findOne({ name: 'Tx Org Dup' });
  assert.equal(org.status, ORGANIZATION_LIFECYCLE.ONBOARDING);

  const membership = await OrganizationMembership.findOne({
    organizationId: org._id,
    role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
  });
  assert.ok(membership, 'owner membership created');

  assert.equal(
    await OrganizationMembership.countDocuments({ organizationId: org._id, role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER }),
    1,
    'must be exactly one owner membership'
  );
  assert.equal(
    await OrganizationInvitation.findOne({ _id: invitation._id }).then((i) => i.status),
    INVITATION_STATUS.ACCEPTED
  );

});

// ═══════════════════════════════════════════════════════════════════════════
// Standalone path (documented fallback)
// ═══════════════════════════════════════════════════════════════════════════

test('standalone: fallback completes the intended operation', async () => {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_txn_standalone1' });
  stopTestDb = stop;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.equal(hello.setName, undefined, 'MongoDB endpoint must be standalone');
  await initModels();
  const admin = await seedAdmin();

  const res = await invitationService.createOrganizationWithOwner({
    adminUser: admin,
    name: 'Standalone Org',
    ownerEmail: 'standalone.owner@qa.com',
  });

  const org = await Organization.findOne({ name: 'Standalone Org' });
  assert.ok(org, 'organization should be created via fallback');
  assert.equal(org.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);
  assert.equal(await OrganizationInvitation.countDocuments({ email: 'standalone.owner@qa.com' }), 1);
  assert.ok(res.delivery);

});

test('standalone: arbitrary application error propagates (not swallowed as unsupported-transaction)', async () => {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_txn_standalone2' });
  stopTestDb = stop;
  await mongoose.connect(uri);
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  assert.equal(hello.setName, undefined, 'MongoDB endpoint must be standalone');
  await initModels();
  const admin = await seedAdmin();

  const restore = forceAuditError();
  await assert.rejects(
    invitationService.createOrganizationWithOwner({
      adminUser: admin,
      name: 'Standalone Fail',
      ownerEmail: 'fail.owner@qa.com',
    }),
    (error) => error.message === 'INJECTED_AUDIT_FAILURE'
  );
  restore();

  assert.equal(await Organization.countDocuments({ name: 'Standalone Fail' }), 0);
  assert.equal(await OrganizationInvitation.countDocuments({ email: 'fail.owner@qa.com' }), 0);
  assert.equal(await AuditLog.countDocuments({}), 0);
});

test('standalone: failed acceptance compensates user, membership, audit, and invitation writes', async () => {
  const { uri, stop } = await createTestDb({ dbName: 'queueless_txn_standalone3' });
  stopTestDb = stop;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  await initModels();
  const admin = await seedAdmin();
  const { invitation, delivery } = await invitationService.createOrganizationWithOwner({
    adminUser: admin,
    name: 'Standalone Accept Rollback',
    ownerEmail: 'standalone.accept.rollback@qa.com',
  });
  const token = (delivery.previewUrl || '').split('token=')[1];

  const originalRecordAudit = auditService.recordAudit;
  let auditCalls = 0;
  const applicationError = new Error('INJECTED_ACCEPT_AUDIT_FAILURE');
  auditService.recordAudit = async (...args) => {
    auditCalls += 1;
    if (auditCalls === 2) throw applicationError;
    return originalRecordAudit(...args);
  };
  restoreAudit = () => { auditService.recordAudit = originalRecordAudit; };

  await assert.rejects(
    invitationService.acceptInvitation({
      token,
      registration: { name: 'Rollback Owner', password: 'Password123!' },
    }),
    (error) => error === applicationError
  );
  restoreAudit();

  assert.equal(await User.countDocuments({ email: 'standalone.accept.rollback@qa.com' }), 0);
  assert.equal(await OrganizationMembership.countDocuments({ organizationId: invitation.organizationId }), 0);
  assert.equal(await OrganizationInvitation.findById(invitation._id).then((row) => row.status), INVITATION_STATUS.PENDING);
  assert.equal(
    await Organization.findById(invitation.organizationId).then((row) => row.status),
    ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION
  );
  assert.equal(await AuditLog.countDocuments({ organizationId: invitation.organizationId }), 2);
});

test('unsupported transaction detection requires the standalone server error signature', () => {
  assert.equal(isUnsupportedTransactionError({
    code: 20,
    codeName: 'IllegalOperation',
    message: 'Transaction numbers are only allowed on a replica set member or mongos',
  }), true);
  assert.equal(isUnsupportedTransactionError({
    code: 20,
    codeName: 'IllegalOperation',
    message: 'This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.',
  }), true);
  assert.equal(isUnsupportedTransactionError(new Error('application says replica set member')), false);
  assert.equal(isUnsupportedTransactionError({
    code: 11000,
    codeName: 'DuplicateKey',
    message: 'Transaction numbers are only allowed on a replica set member or mongos',
  }), false);
});

test('transaction sessions end after success and application failure', async () => {
  const originalStartSession = mongoose.startSession;
  const ended = [];
  mongoose.startSession = async () => {
    const id = ended.length;
    return {
      withTransaction: async (operation, options) => {
        assert.equal(options.timeoutMS, TRANSACTION_TIMEOUT_MS);
        return operation();
      },
      endSession: async () => { ended.push(id); },
    };
  };
  try {
    assert.equal(await withTransaction(async () => 'committed'), 'committed');
    const originalError = new Error('application failure');
    await assert.rejects(withTransaction(async () => { throw originalError; }), (error) => error === originalError);
    assert.deepEqual(ended, [0, 1]);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test('unsupported transactions retry the operation without a session after ending the failed session', async () => {
  const originalStartSession = mongoose.startSession;
  let ended = false;
  mongoose.startSession = async () => ({
    withTransaction: async () => {
      const error = new Error('Transaction numbers are only allowed on a replica set member or mongos');
      error.code = 20;
      error.codeName = 'IllegalOperation';
      throw error;
    },
    endSession: async () => { ended = true; },
  });
  try {
    let receivedSession = undefined;
    const result = await withTransaction(async (session) => {
      receivedSession = session;
      return 'standalone fallback';
    });
    assert.equal(result, 'standalone fallback');
    assert.equal(receivedSession, null);
    assert.equal(ended, true);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test('retryable-write topology errors retry the operation without a session after ending the failed session', async () => {
  const originalStartSession = mongoose.startSession;
  let ended = false;
  mongoose.startSession = async () => ({
    withTransaction: async () => {
      const error = new Error(
        'This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.'
      );
      error.code = 20;
      error.codeName = 'IllegalOperation';
      throw error;
    },
    endSession: async () => { ended = true; },
  });
  try {
    let receivedSession = undefined;
    const result = await withTransaction(async (session) => {
      receivedSession = session;
      return 'standalone fallback';
    });
    assert.equal(result, 'standalone fallback');
    assert.equal(receivedSession, null);
    assert.equal(ended, true);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test('unsupported transactions do not fall back when the caller requires atomicity', async () => {
  const originalStartSession = mongoose.startSession;
  const unsupportedError = Object.assign(
    new Error('Transaction numbers are only allowed on a replica set member or mongos'),
    { code: 20, codeName: 'IllegalOperation' }
  );
  let ended = false;
  let calls = 0;
  mongoose.startSession = async () => ({
    withTransaction: async () => { throw unsupportedError; },
    endSession: async () => { ended = true; },
  });
  try {
    await assert.rejects(
      withTransaction(async () => { calls += 1; }, { allowStandaloneFallback: false }),
      (error) => error === unsupportedError
    );
    assert.equal(calls, 0);
    assert.equal(ended, true);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test('session-creation errors propagate without running a non-transactional fallback', async () => {
  const originalStartSession = mongoose.startSession;
  const originalError = new Error('session initialization failed');
  mongoose.startSession = async () => { throw originalError; };
  try {
    let ran = false;
    await assert.rejects(withTransaction(async () => { ran = true; }), (error) => error === originalError);
    assert.equal(ran, false);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});
