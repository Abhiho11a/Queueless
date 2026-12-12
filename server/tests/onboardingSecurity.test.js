const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../src/app');
const User = require('../src/models/User');
const { Organization } = require('../src/models/Organization');
const OrganizationMembership = require('../src/models/OrganizationMembership');
const OrganizationInvitation = require('../src/models/OrganizationInvitation');
const AuditLog = require('../src/models/AuditLog');
const auditService = require('../src/services/audit.service');
const provisioningService = require('../src/services/provisioning.service');
const { ROLES, MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, ORGANIZATION_LIFECYCLE } = require('../src/constants');
const { permissionsForMembershipRole, PERMISSIONS } = require('../src/policies/permissions');

describe('Organization-owner onboarding security & lifecycle regressions', () => {
  let mongoServer;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
  });

  it('provisions an active owner account safely and rejects conflicting credentials or slugs', async () => {
    const superAdmin = await User.create({
      name: 'Root Admin',
      email: 'root-provision@test.com',
      password: 'Password123!',
      role: ROLES.SUPER_ADMIN,
      platformRole: 'SUPER_ADMIN',
    });
    const superLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: superAdmin.email, password: 'Password123!' });
    const token = superLogin.body.data.token;

    const response = await request(app)
      .post('/api/super-admin/organizations/provision')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Provisioned Org',
        slug: 'provisioned-org',
        adminName: 'Provisioned Owner',
        adminEmail: 'owner-provision@test.com',
        adminPassword: 'InitialPass123',
      });

    assert.equal(response.status, 201);
    assert.equal(response.body.data.organization.status, ORGANIZATION_LIFECYCLE.ONBOARDING);
    assert.equal(response.body.data.user.password, undefined);
    assert.equal(response.body.data.user.mustChangePassword, true);

    const owner = await User.findOne({ email: 'owner-provision@test.com' }).select('+password');
    assert.ok(owner.password);
    assert.notEqual(owner.password, 'InitialPass123');
    assert.equal(owner.organizationId.toString(), response.body.data.organization._id);
    assert.equal(await owner.comparePassword('InitialPass123'), true);

    const membership = await OrganizationMembership.findOne({ userId: owner._id });
    assert.equal(membership.role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
    assert.equal(membership.status, MEMBERSHIP_STATUS.ACTIVE);

    const organizations = await request(app)
      .get('/api/super-admin/organizations')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(organizations.status, 200);
    assert.equal(organizations.body.data.items[0].adminEmail, owner.email);
    assert.equal(organizations.body.data.items[0].ownerMembershipStatus, MEMBERSHIP_STATUS.ACTIVE);
    assert.equal(JSON.stringify(organizations.body).includes('InitialPass123'), false);

    const ownerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: owner.email, password: 'InitialPass123' });
    assert.equal(ownerLogin.status, 200);
    assert.equal(ownerLogin.body.data.mustChangePassword, true);

    const restrictedProfile = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${ownerLogin.body.data.token}`)
      .send({ name: 'Should Not Update Yet' });
    assert.equal(restrictedProfile.status, 403);
    assert.match(restrictedProfile.body.message, /must change your initial password/i);

    const passwordChange = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${ownerLogin.body.data.token}`)
      .send({ currentPassword: 'InitialPass123', newPassword: 'ChangedPass456' });
    assert.equal(passwordChange.status, 200);
    assert.equal(passwordChange.body.data.user.mustChangePassword, false);

    const profileAfterChange = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${passwordChange.body.data.token}`)
      .send({ name: 'Updated Owner' });
    assert.equal(profileAfterChange.status, 200);

    const duplicateEmail = await request(app)
      .post('/api/super-admin/organizations/provision')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Another Org',
        slug: 'another-org',
        adminName: 'Existing Owner',
        adminEmail: 'OWNER-PROVISION@test.com',
        adminPassword: 'AnotherPass123',
      });
    assert.equal(duplicateEmail.status, 409);

    const duplicateSlug = await request(app)
      .post('/api/super-admin/organizations/provision')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Duplicate Slug Org',
        slug: 'provisioned-org',
        adminName: 'Other Owner',
        adminEmail: 'other-owner@test.com',
        adminPassword: 'AnotherPass123',
      });
    assert.equal(duplicateSlug.status, 409);

    const weakPassword = await request(app)
      .post('/api/super-admin/organizations/provision')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Weak Password Org',
        slug: 'weak-password-org',
        adminName: 'Weak Password Owner',
        adminEmail: 'weak-password-owner@test.com',
        adminPassword: 'allletters',
      });
    assert.equal(weakPassword.status, 422);
    assert.equal(await Organization.countDocuments({}), 1);
  });

  it('rejects login for accounts whose organization memberships are all inactive', async () => {
    const organization = await Organization.create({
      name: 'Inactive Membership Org',
      slug: 'inactive-membership-org',
      industryType: 'OTHER',
      status: ORGANIZATION_LIFECYCLE.ACTIVE,
    });
    const user = await User.create({
      name: 'Inactive Owner',
      email: 'inactive-owner@test.com',
      password: 'Password123!',
      role: ROLES.ORGANIZATION_ADMIN,
      organizationId: organization._id,
    });
    await OrganizationMembership.create({
      userId: user._id,
      organizationId: organization._id,
      role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
      status: MEMBERSHIP_STATUS.INACTIVE,
    });

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Password123!' });
    assert.equal(login.status, 403);
    assert.match(login.body.message, /membership is inactive/i);
    assert.equal(await OrganizationMembership.countDocuments({ userId: user._id }), 1);
  });

  it('compensates standalone provisioning writes when audit recording fails', async () => {
    const superAdmin = await User.create({
      name: 'Root Admin',
      email: 'root-compensation@test.com',
      password: 'Password123!',
      role: ROLES.SUPER_ADMIN,
      platformRole: 'SUPER_ADMIN',
    });
    const originalRecordAudit = auditService.recordAudit;
    let calls = 0;
    auditService.recordAudit = async (...args) => {
      calls += 1;
      if (calls === 2) throw new Error('INJECTED_PROVISIONING_AUDIT_FAILURE');
      return originalRecordAudit(...args);
    };

    try {
      await assert.rejects(
        provisioningService.provisionOrganizationWithAdmin({
          adminUser: superAdmin,
          name: 'Compensated Org',
          slug: 'compensated-org',
          adminName: 'Compensated Owner',
          adminEmail: 'compensated-owner@test.com',
          adminPassword: 'InitialPass123',
        }),
        /INJECTED_PROVISIONING_AUDIT_FAILURE/
      );
    } finally {
      auditService.recordAudit = originalRecordAudit;
    }

    assert.equal(await Organization.countDocuments({ slug: 'compensated-org' }), 0);
    assert.equal(await User.countDocuments({ email: 'compensated-owner@test.com' }), 0);
    assert.equal(await OrganizationMembership.countDocuments({}), 0);
    assert.equal(await AuditLog.countDocuments({}), 0);
  });

  it('rejects CUSTOMER and STAFF from POST /api/organizations (RBAC enforced)', async () => {
    await User.create({
      name: 'Cust User',
      email: 'cust@test.com',
      password: 'Password123!',
      role: ROLES.CUSTOMER,
    });
    await User.create({
      name: 'Staff User',
      email: 'staff@test.com',
      password: 'Password123!',
      role: ROLES.STAFF,
    });

    const custLogin = await request(app).post('/api/auth/login').send({ email: 'cust@test.com', password: 'Password123!' });
    const staffLogin = await request(app).post('/api/auth/login').send({ email: 'staff@test.com', password: 'Password123!' });

    const r1 = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${custLogin.body.data.token}`)
      .send({ name: 'Rogue Org 1', industryType: 'OTHER' });
    assert.equal(r1.status, 403);

    const r2 = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${staffLogin.body.data.token}`)
      .send({ name: 'Rogue Org 2', industryType: 'OTHER' });
    assert.equal(r2.status, 403);
  });

  it('allows unassigned ORGANIZATION_ADMIN to create org once and blocks duplicate org creation', async () => {
    const admin = await User.create({
      name: 'Unassigned Admin',
      email: 'newadmin@test.com',
      password: 'Password123!',
      role: ROLES.ORGANIZATION_ADMIN,
    });

    const loginRes = await request(app).post('/api/auth/login').send({ email: 'newadmin@test.com', password: 'Password123!' });
    const token = loginRes.body.data.token;

    const first = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'First Org', industryType: 'HEALTHCARE' });
    assert.equal(first.status, 201);
    assert.equal(first.body.data.membershipCreated, true);

    const memberships = await OrganizationMembership.find({ userId: admin._id }).lean();
    assert.equal(memberships.length, 1);
    assert.equal(memberships[0].role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
    assert.equal(memberships[0].status, MEMBERSHIP_STATUS.ACTIVE);

    // Duplicate organization attempt must be rejected
    const second = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Duplicate Org', industryType: 'HEALTHCARE' });
    assert.equal(second.status, 409);
  });

  it('blocks user with PENDING invitation from bypassing acceptance by creating another org', async () => {
    const superAdmin = await User.create({
      name: 'Root Admin',
      email: 'root@test.com',
      password: 'Password123!',
      role: ROLES.SUPER_ADMIN,
      platformRole: 'SUPER_ADMIN',
    });

    const superLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'root@test.com', password: 'Password123!' });
    const superToken = superLogin.body.data.token;

    const provRes = await request(app)
      .post('/api/super-admin/organizations')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: 'Invited Org',
        slug: 'invited-org',
        industryType: 'BANKING',
        ownerEmail: 'invited-owner@test.com',
        ownerName: 'Invited Owner',
      });
    assert.equal(provRes.status, 201);
    const provisioned = provRes.body.data;
    assert.equal(provisioned.organization.status, ORGANIZATION_LIFECYCLE.PENDING_OWNER_ACTIVATION);

    // User self-registers with same email instead of accepting invite
    await User.create({
      name: 'Invited Owner',
      email: 'invited-owner@test.com',
      password: 'Password123!',
      role: ROLES.ORGANIZATION_ADMIN,
    });

    // Login must NOT auto-activate pending invitation or create memberships
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'invited-owner@test.com', password: 'Password123!' });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.token;

    const membershipsAfterLogin = await OrganizationMembership.find({}).lean();
    assert.equal(membershipsAfterLogin.length, 0);

    // Attempting to create a different org must fail with 409
    const createRes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bypass Org', industryType: 'OTHER' });
    assert.equal(createRes.status, 409);

    // Pending invitation remains PENDING until explicitly accepted
    const inv = await OrganizationInvitation.findById(provisioned.invitation._id).lean();
    assert.equal(inv.status, 'PENDING');

    // Explicit invitation acceptance creates 1 ACTIVE OWNER membership and transitions org -> ONBOARDING
    const previewUrl = provisioned.delivery && (provisioned.delivery.acceptUrl || provisioned.delivery.previewUrl);
    assert.ok(previewUrl, 'Expected acceptUrl/previewUrl in test environment');
    const rawToken = new URLSearchParams(previewUrl.split('?')[1]).get('token');
    assert.ok(rawToken, 'Expected raw token in previewUrl');

    const acceptRes = await request(app)
      .post('/api/invitations/accept')
      .set('Authorization', `Bearer ${token}`)
      .send({ token: rawToken });
    assert.equal(acceptRes.status, 200);

    const membershipsAfterAccept = await OrganizationMembership.find({
      organizationId: provisioned.organization._id,
    }).lean();
    assert.equal(membershipsAfterAccept.length, 1);
    assert.equal(membershipsAfterAccept[0].role, MEMBERSHIP_ROLES.ORGANIZATION_OWNER);
    assert.equal(membershipsAfterAccept[0].status, MEMBERSHIP_STATUS.ACTIVE);

    const ownerPerms = permissionsForMembershipRole(membershipsAfterAccept[0].role);
    assert.ok(ownerPerms.includes(PERMISSIONS.ORG_UPDATE_SETTINGS));
    assert.ok(ownerPerms.includes(PERMISSIONS.ANALYTICS_ORG));

    const updatedOrg = await Organization.findById(provisioned.organization._id).lean();
    assert.equal(updatedOrg.status, ORGANIZATION_LIFECYCLE.ONBOARDING);
  });

  it('analytics membership fallback resolves active membership org and enforces tenant isolation', async () => {
    const orgA = await Organization.create({ name: 'Org A', slug: 'org-a', industryType: 'OTHER', status: 'ACTIVE' });
    const orgB = await Organization.create({ name: 'Org B', slug: 'org-b', industryType: 'OTHER', status: 'ACTIVE' });

    // Admin has organizationId: null on User, but ACTIVE OWNER membership on orgA
    const userA = await User.create({
      name: 'Owner A',
      email: 'ownera@test.com',
      password: 'Password123!',
      role: ROLES.ORGANIZATION_ADMIN,
      organizationId: null,
    });
    await OrganizationMembership.create({
      userId: userA._id,
      organizationId: orgA._id,
      role: MEMBERSHIP_ROLES.ORGANIZATION_OWNER,
      status: MEMBERSHIP_STATUS.ACTIVE,
      activatedAt: new Date(),
    });

    const loginRes = await request(app).post('/api/auth/login').send({ email: 'ownera@test.com', password: 'Password123!' });
    const token = loginRes.body.data.token;

    const okRes = await request(app)
      .get('/api/analytics/overview')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(okRes.status, 200);

    const crossTenantRes = await request(app)
      .get(`/api/analytics/overview?organizationId=${orgB._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(crossTenantRes.status, 403);
  });

  it('server.js shutdown is idempotent and completes before re-raising SIGUSR2', async () => {
    const serverMod = require('../src/server');
    const events = [];
    const origDisconnect = serverMod.io.disconnectSockets.bind(serverMod.io);
    const origKill = process.kill;

    serverMod.io.disconnectSockets = (...args) => {
      events.push('disconnectSockets');
      return origDisconnect(...args);
    };
    process.kill = (pid, sig) => {
      events.push(`kill:${sig}`);
      return true;
    };

    try {
      await Promise.all([
        serverMod.handleSignal('SIGUSR2'),
        serverMod.handleSignal('SIGUSR2'),
      ]);
      // disconnectSockets only ran once, and happened strictly before kill:SIGUSR2
      const disconnectCount = events.filter((e) => e === 'disconnectSockets').length;
      const killCount = events.filter((e) => e === 'kill:SIGUSR2').length;
      assert.equal(disconnectCount, 1);
      assert.equal(killCount, 1);
      assert.ok(events.indexOf('disconnectSockets') < events.indexOf('kill:SIGUSR2'));
    } finally {
      serverMod.io.disconnectSockets = origDisconnect;
      process.kill = origKill;
    }
  });
});
