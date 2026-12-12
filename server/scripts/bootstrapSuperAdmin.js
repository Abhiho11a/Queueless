/**
 * Secure initial Super Admin bootstrap.
 *
 * Run: npm run superadmin:bootstrap
 *
 * Behavior:
 *  - Connects to MongoDB using the project environment.
 *  - Creates the INITIAL Super Admin ONLY if none exists (idempotent).
 *  - Generates a one-time activation token (hash stored, 24h expiry).
 *  - Prints a DEVELOPMENT-ONLY setup link (never stored/sent in production).
 *
 * Environment variables (all optional):
 *  - SUPER_ADMIN_EMAIL : email for the initial Super Admin
 *  - SUPER_ADMIN_NAME  : display name for the initial Super Admin
 *
 * Never commit produced tokens or secrets. This script only prints them to
 * the terminal for local setup; in production use a real email provider.
 */

// Resolve the initial Super Admin email. Explicit configuration (env or
// --email=<address>) is required: an empty value is an error rather than
// silently falling back to a predictable default address (L-14).
const resolveBootstrapEmail = () => {
  const envEmail = process.env.SUPER_ADMIN_EMAIL;
  if (envEmail && String(envEmail).trim()) {
    return String(envEmail).trim();
  }

  const equalsArg = process.argv.find((a) => a.startsWith('--email='));
  if (equalsArg) {
    const value = equalsArg.split('=')[1];
    if (value && String(value).trim()) {
      return String(value).trim();
    }
    throw new Error(
      'A Super Admin email is required: use --email=<address> or set SUPER_ADMIN_EMAIL.'
    );
  }

  const spaceArgIndex = process.argv.indexOf('--email');
  if (spaceArgIndex !== -1) {
    const value = process.argv[spaceArgIndex + 1];
    if (value && !value.startsWith('--')) {
      return String(value).trim();
    }
    throw new Error(
      'A Super Admin email is required: use --email=<address> or set SUPER_ADMIN_EMAIL.'
    );
  }

  throw new Error(
    'A Super Admin email is required: use --email=<address> or set SUPER_ADMIN_EMAIL.'
  );
};

const mongoose = require('mongoose');
const config = require('../src/config/environment');
const { bootstrapSuperAdmin } = require('../src/services/auth.service');

const run = async () => {
  const email = resolveBootstrapEmail();
  const name = process.env.SUPER_ADMIN_NAME || 'Platform Super Admin';

  await mongoose.connect(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
  });

  try {
    const { admin, activationToken, expiresAt } = await bootstrapSuperAdmin({ email, name });

    console.log('\n======================================================');
    console.log('✅ SUPER ADMIN BOOTSTRAP COMPLETE');
    console.log('======================================================');
    console.log(`   Account     : ${admin.email} (${admin.role})`);
    console.log(`   Status      : ${admin.status}`);
    console.log(`   Token expiry : ${expiresAt.toISOString()}`);
    console.log('\n   DEVELOPMENT-ONLY SETUP LINK (do not use in production):');
    console.log(`   ${config.CLIENT_URL}/super-admin/setup?email=${encodeURIComponent(admin.email)}&token=${activationToken}`);
    console.log('\n   Complete setup at the link above to set your password and activate the account.');
    console.log('======================================================\n');
  } catch (err) {
    console.error('\n❌ Bootstrap failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
