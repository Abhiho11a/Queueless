const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('./src/models/User');
const { Organization } = require('./src/models/Organization');
const Branch = require('./src/models/Branch');
const config = require('./src/config/environment');
const { ROLES } = require('./src/constants');

/**
 * Destructive demo seeding is forbidden in production. Initial platform
 * administrators must be provisioned with `npm run superadmin:bootstrap`,
 * which uses a one-time setup token instead of a known password.
 */
const assertSeedAllowed = (env = process.env) => {
  if (env.NODE_ENV === 'production' && env.ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error(
      'Refusing to seed demo data in production. Use "npm run superadmin:bootstrap" for initial admin provisioning.'
    );
  }
};

const seedDemoData = async ({ env = process.env } = {}) => {
  assertSeedAllowed(env);
  try {
    console.log('[Seed] Connecting to MongoDB...');
    await mongoose.connect(config.MONGODB_URI);

    // Demo credentials are never hardcoded. Use SEED_DEMO_PASSWORD when you
    // want a deterministic local password; otherwise generate one and print it
    // once. Seeded accounts must rotate it on first login.
    const demoPassword = env.SEED_DEMO_PASSWORD || crypto.randomBytes(12).toString('base64url');
    const passwordIsGenerated = !env.SEED_DEMO_PASSWORD;
    let createdDemoAccount = false;


    // 1. Create Organization (Tenant / Shop)
    let org = await Organization.findOne({ slug: 'metro-tech-store' });
    if (!org) {
      org = await Organization.create({
        name: 'Metro Tech Store',
        slug: 'metro-tech-store',
        industryType: 'RETAIL',
        branding: {
          primaryColor: '#6366f1',
          accentColor: '#14b8a6',
        },
        settings: {
          allowWalkIns: true,
          allowAppointments: true,
          maxAdvanceBookingDays: 7,
        },
      });
      console.log('✅ Created Demo Organization: Metro Tech Store');
    }

    // 2. Create Default Branch
    let branch = await Branch.findOne({ organizationId: org._id, code: 'MAIN' });
    if (!branch) {
      branch = await Branch.create({
        organizationId: org._id,
        name: 'Downtown Flagship Branch',
        code: 'MAIN',
        phone: '+1-555-0199',
        address: {
          street: '100 Innovation Way',
          city: 'Tech City',
          state: 'CA',
          zipCode: '94016',
          country: 'USA',
        },
      });
      console.log('✅ Created Demo Branch: Downtown Flagship Branch');
    }

    // 3. Create Organization Admin User
    const adminEmail = 'admin@queueless.com';
    let admin = await User.findOne({ email: adminEmail });
    if (!admin) {
      admin = await User.create({
        name: 'Alex Rivera (Org Admin)',
        email: adminEmail,
        password: demoPassword,
        phone: '+15550100',
        role: ROLES.ORGANIZATION_ADMIN,
        organizationId: org._id,
        status: 'ACTIVE',
        mustChangePassword: true,
      });
      createdDemoAccount = true;
      console.log('✅ Created Demo Org Admin: admin@queueless.com');
    } else {
      admin.organizationId = org._id;
      await admin.save();
    }

    // 4. Create Staff User
    const staffEmail = 'staff@queueless.com';
    let staff = await User.findOne({ email: staffEmail });
    if (!staff) {
      staff = await User.create({
        name: 'Sarah Connor (Counter Staff)',
        email: staffEmail,
        password: demoPassword,
        phone: '+15550101',
        role: ROLES.STAFF,
        organizationId: org._id,
        assignedBranchId: branch._id,
        status: 'ACTIVE',
        mustChangePassword: true,
      });
      createdDemoAccount = true;
      console.log('✅ Created Demo Staff User: staff@queueless.com');
    }

    // 4a. Ensure the demo staff operator has an ACTIVE STAFF membership and
    // branch assignment — without them the membership-gated staff console
    // can never be entered (BUG-07). Idempotent: heals pre-existing seeds.
    const OrganizationMembership = require('./src/models/OrganizationMembership');
    const BranchAssignment = require('./src/models/BranchAssignment');
    const { MEMBERSHIP_ROLES, MEMBERSHIP_STATUS, BRANCH_ASSIGNMENT_STATUS } = require('./src/constants');
    let staffMembership = await OrganizationMembership.findOne({ userId: staff._id, organizationId: org._id });
    if (!staffMembership) {
      staffMembership = await OrganizationMembership.create({
        userId: staff._id,
        organizationId: org._id,
        role: MEMBERSHIP_ROLES.STAFF,
        status: MEMBERSHIP_STATUS.ACTIVE,
        branchIds: [branch._id],
      });
      console.log('✅ Created Demo Staff Membership + Branch Assignment');
    }
    const existingAssignment = await BranchAssignment.findOne({ membershipId: staffMembership._id, branchId: branch._id });
    if (!existingAssignment) {
      await BranchAssignment.create({
        membershipId: staffMembership._id,
        organizationId: org._id,
        branchId: branch._id,
        serviceIds: [],
        counterIds: [],
        status: BRANCH_ASSIGNMENT_STATUS.ACTIVE,
        assignedBy: staff._id,
      });
    }

    // Super Admin is intentionally NOT seeded. Provision it securely with:
    //   npm run superadmin:bootstrap
    // which issues a one-time setup token instead of a known password.

    if (createdDemoAccount && passwordIsGenerated) {
      console.log('[Seed] Generated one-time demo password for seeded accounts:', demoPassword);
    }

    // 5. Seed Real Departments
    const Department = require('./src/models/Department');
    let deptCsr = await Department.findOne({ branchId: branch._id, code: 'CSR' });
    if (!deptCsr) {
      deptCsr = await Department.create({
        organizationId: org._id,
        branchId: branch._id,
        name: 'Customer Support & Returns',
        code: 'CSR',
        description: 'Customer inquiries, returns, and general assistance',
      });
      console.log('✅ Created Department: Customer Support & Returns');
    }

    let deptTech = await Department.findOne({ branchId: branch._id, code: 'TECH' });
    if (!deptTech) {
      deptTech = await Department.create({
        organizationId: org._id,
        branchId: branch._id,
        name: 'Technical Support & Repair',
        code: 'TECH',
        description: 'Hardware diagnostics, repairs, and device inspections',
      });
      console.log('✅ Created Department: Technical Support & Repair');
    }

    // 6. Seed Real Services
    const Service = require('./src/models/Service');
    let serviceExp = await Service.findOne({ branchId: branch._id, prefix: 'EXP' });
    if (!serviceExp) {
      serviceExp = await Service.create({
        organizationId: org._id,
        branchId: branch._id,
        departmentId: deptCsr._id,
        name: 'Express Check-In & Pickup',
        prefix: 'EXP',
        description: 'Fast track pickup for pre-ordered devices and swift document drop-off',
        estimatedDurationMin: 5,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Express Check-In & Pickup');
    }

    let serviceTech = await Service.findOne({ branchId: branch._id, prefix: 'TC' });
    if (!serviceTech) {
      serviceTech = await Service.create({
        organizationId: org._id,
        branchId: branch._id,
        departmentId: deptTech._id,
        name: 'Diagnostics & Repair Desk',
        prefix: 'TC',
        description: 'In-depth hardware diagnosis, screen replacements, and OS recovery',
        estimatedDurationMin: 20,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Diagnostics & Repair Desk');
    }

    let serviceRet = await Service.findOne({ branchId: branch._id, prefix: 'RET' });
    if (!serviceRet) {
      serviceRet = await Service.create({
        organizationId: org._id,
        branchId: branch._id,
        departmentId: deptCsr._id,
        name: 'Returns & Warranty Exchange',
        prefix: 'RET',
        description: 'Returns processing, invoice verification, and warranty fulfillment',
        estimatedDurationMin: 12,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Returns & Warranty Exchange');
    }

    // 7. Seed Real Counters
    const Counter = require('./src/models/Counter');
    let counter1 = await Counter.findOne({ branchId: branch._id, counterNumber: 'Counter 1' });
    if (!counter1) {
      counter1 = await Counter.create({
        organizationId: org._id,
        branchId: branch._id,
        departmentId: deptCsr._id,
        counterNumber: 'Counter 1',
        supportedServiceIds: [serviceExp._id, serviceRet._id],
        currentStaffId: staff._id,
        status: 'ACTIVE',
      });
      console.log('✅ Created Counter: Counter 1 (Express & Returns)');
    }

    let counter2 = await Counter.findOne({ branchId: branch._id, counterNumber: 'Counter 2' });
    if (!counter2) {
      counter2 = await Counter.create({
        organizationId: org._id,
        branchId: branch._id,
        departmentId: deptTech._id,
        counterNumber: 'Counter 2',
        supportedServiceIds: [serviceTech._id],
        status: 'ACTIVE',
      });
      console.log('✅ Created Counter: Counter 2 (Tech Support)');
    }

    // ======================================================
    // 8. Seed HEALTHCARE Organization: City Care Medical Center
    // ======================================================
    let healthOrg = await Organization.findOne({ slug: 'city-care-medical' });
    if (!healthOrg) {
      healthOrg = await Organization.create({
        name: 'City Care Medical Center',
        slug: 'city-care-medical',
        industryType: 'HEALTHCARE',
        branding: {
          primaryColor: '#10b981',
          accentColor: '#14b8a6',
        },
        settings: {
          allowWalkIns: true,
          allowAppointments: true,
          maxAdvanceBookingDays: 14,
        },
      });
      console.log('✅ Created Demo Organization: City Care Medical Center (HEALTHCARE)');
    }

    let healthBranch = await Branch.findOne({ organizationId: healthOrg._id, code: 'CLINIC-MAIN' });
    if (!healthBranch) {
      healthBranch = await Branch.create({
        organizationId: healthOrg._id,
        name: 'Downtown Medical Pavilion',
        code: 'CLINIC-MAIN',
        phone: '+1-555-0240',
        address: {
          street: '450 Wellness Blvd',
          city: 'Health City',
          state: 'CA',
          zipCode: '94020',
          country: 'USA',
        },
      });
      console.log('✅ Created Healthcare Branch: Downtown Medical Pavilion');
    }

    let deptOpd = await Department.findOne({ branchId: healthBranch._id, code: 'OPD' });
    if (!deptOpd) {
      deptOpd = await Department.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        name: 'General Medicine & OPD',
        code: 'OPD',
        description: 'Primary health consultations, routine checkups, and triage',
      });
      console.log('✅ Created Department: General Medicine & OPD');
    }

    let deptDiag = await Department.findOne({ branchId: healthBranch._id, code: 'LAB' });
    if (!deptDiag) {
      deptDiag = await Department.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        name: 'Diagnostics & Pathology',
        code: 'LAB',
        description: 'Blood work, urinalysis, imaging, and lab diagnostics',
      });
      console.log('✅ Created Department: Diagnostics & Pathology');
    }

    let srvDoc = await Service.findOne({ branchId: healthBranch._id, prefix: 'DOC' });
    if (!srvDoc) {
      srvDoc = await Service.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        departmentId: deptOpd._id,
        name: 'General Physician Consultation',
        prefix: 'DOC',
        description: 'Comprehensive consultation with primary care physicians and prescription reviews',
        estimatedDurationMin: 15,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: General Physician Consultation');
    }

    let srvLab = await Service.findOne({ branchId: healthBranch._id, prefix: 'LAB' });
    if (!srvLab) {
      srvLab = await Service.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        departmentId: deptDiag._id,
        name: 'Fast-Track Blood & Lab Tests',
        prefix: 'LAB',
        description: 'Routine blood draws, diagnostic samples, and expedited lab screenings',
        estimatedDurationMin: 8,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Fast-Track Blood & Lab Tests');
    }

    let counterH1 = await Counter.findOne({ branchId: healthBranch._id, counterNumber: 'Consult Room 1' });
    if (!counterH1) {
      await Counter.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        departmentId: deptOpd._id,
        counterNumber: 'Consult Room 1',
        supportedServiceIds: [srvDoc._id],
        status: 'ACTIVE',
      });
      console.log('✅ Created Counter: Consult Room 1');
    }

    let counterH2 = await Counter.findOne({ branchId: healthBranch._id, counterNumber: 'Phlebotomy Desk' });
    if (!counterH2) {
      await Counter.create({
        organizationId: healthOrg._id,
        branchId: healthBranch._id,
        departmentId: deptDiag._id,
        counterNumber: 'Phlebotomy Desk',
        supportedServiceIds: [srvLab._id],
        status: 'ACTIVE',
      });
      console.log('✅ Created Counter: Phlebotomy Desk');
    }

    // ======================================================
    // 9. Seed BANKING Organization: Horizon Capital Bank
    // ======================================================
    let bankOrg = await Organization.findOne({ slug: 'horizon-capital-bank' });
    if (!bankOrg) {
      bankOrg = await Organization.create({
        name: 'Horizon Capital Bank',
        slug: 'horizon-capital-bank',
        industryType: 'BANKING',
        branding: {
          primaryColor: '#2563eb',
          accentColor: '#38bdf8',
        },
        settings: {
          allowWalkIns: true,
          allowAppointments: true,
          maxAdvanceBookingDays: 10,
        },
      });
      console.log('✅ Created Demo Organization: Horizon Capital Bank (BANKING)');
    }

    let bankBranch = await Branch.findOne({ organizationId: bankOrg._id, code: 'BANK-HQ' });
    if (!bankBranch) {
      bankBranch = await Branch.create({
        organizationId: bankOrg._id,
        name: 'Financial District Branch',
        code: 'BANK-HQ',
        phone: '+1-555-0350',
        address: {
          street: '88 Wall Street',
          city: 'Finance Center',
          state: 'NY',
          zipCode: '10005',
          country: 'USA',
        },
      });
      console.log('✅ Created Banking Branch: Financial District Branch');
    }

    let deptTeller = await Department.findOne({ branchId: bankBranch._id, code: 'TELLER' });
    if (!deptTeller) {
      deptTeller = await Department.create({
        organizationId: bankOrg._id,
        branchId: bankBranch._id,
        name: 'Cash Services & Teller Desk',
        code: 'TELLER',
        description: 'Deposits, withdrawals, wire transfers, and currency transactions',
      });
      console.log('✅ Created Department: Cash Services & Teller Desk');
    }

    let srvTeller = await Service.findOne({ branchId: bankBranch._id, prefix: 'CSH' });
    if (!srvTeller) {
      srvTeller = await Service.create({
        organizationId: bankOrg._id,
        branchId: bankBranch._id,
        departmentId: deptTeller._id,
        name: 'Teller & Cash Transactions',
        prefix: 'CSH',
        description: 'Cash deposits, withdrawal clearances, banker draft issuance',
        estimatedDurationMin: 6,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Teller & Cash Transactions');
    }

    let srvKyc = await Service.findOne({ branchId: bankBranch._id, prefix: 'KYC' });
    if (!srvKyc) {
      srvKyc = await Service.create({
        organizationId: bankOrg._id,
        branchId: bankBranch._id,
        departmentId: deptTeller._id,
        name: 'Account Opening & KYC Verification',
        prefix: 'KYC',
        description: 'New account onboarding, KYC verification, card collection',
        estimatedDurationMin: 15,
        status: 'ACTIVE',
      });
      console.log('✅ Created Service: Account Opening & KYC Verification');
    }

    let counterB1 = await Counter.findOne({ branchId: bankBranch._id, counterNumber: 'Teller Desk 1' });
    if (!counterB1) {
      await Counter.create({
        organizationId: bankOrg._id,
        branchId: bankBranch._id,
        departmentId: deptTeller._id,
        counterNumber: 'Teller Desk 1',
        supportedServiceIds: [srvTeller._id, srvKyc._id],
        status: 'ACTIVE',
      });
      console.log('✅ Created Counter: Teller Desk 1');
    }

    console.log('\n======================================================');
    console.log('🎉 DEMO DATA SEEDED SUCCESSFULLY WITH MULTI-INDUSTRY HIERARCHY!');
    console.log('======================================================');
    console.log('🏢 ORGANIZATIONS SEEDED:');
    console.log('   1. Metro Tech Store (RETAIL) - slug: metro-tech-store');
    console.log('   2. City Care Medical Center (HEALTHCARE) - slug: city-care-medical');
    console.log('   3. Horizon Capital Bank (BANKING) - slug: horizon-capital-bank');
    console.log('👤 Demo accounts: admin@queueless.com, staff@queueless.com');
    console.log('🔐 Passwords are never printed for existing/env-provided accounts.');
    console.log('🛡️  Provision the Super Admin securely: npm run superadmin:bootstrap');
    console.log('======================================================\n');
  } catch (error) {
    console.error('❌ Seeding failed:', error.message);
    throw error;
  }
};

if (require.main === module) {
  seedDemoData()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { seedDemoData, assertSeedAllowed };


