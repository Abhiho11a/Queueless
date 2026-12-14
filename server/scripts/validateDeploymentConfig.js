#!/usr/bin/env node

const mongoose = require('mongoose');

const requireSmtp = process.argv.includes('--require-smtp');
let config;
try {
  config = require('../src/config/environment');
} catch (error) {
  console.error(`[deployment-check] CONFIG_INVALID: ${error.message}`);
  process.exit(1);
}

async function run() {
  if (!config.isStaging && !config.isProduction) {
    console.error('[deployment-check] CONFIG_INVALID: NODE_ENV must be staging or production.');
    process.exit(1);
  }

  const smtpConfigured = Boolean(
    config.SMTP_HOST &&
    config.SMTP_PORT &&
    config.MAILER_PROVIDER &&
    config.SMTP_USER &&
    config.SMTP_PASS &&
    config.SMTP_FROM
  );
  if (requireSmtp && !smtpConfigured) {
    console.error('[deployment-check] SMTP_INVALID: complete SMTP configuration is required.');
    process.exit(1);
  }

  console.log('[deployment-check] Environment: valid');
  console.log(`[deployment-check] NODE_ENV: ${config.NODE_ENV}`);
  console.log(`[deployment-check] MongoDB URI: configured and non-local`);
  console.log(`[deployment-check] JWT: strong secret and expiration configured`);
  console.log(`[deployment-check] CORS origins: ${config.CORS_ORIGINS.length}`);
  console.log(`[deployment-check] SMTP: ${smtpConfigured ? 'configured' : 'not configured'}`);
  console.log(`[deployment-check] Invitation preview: ${config.INVITATION_PREVIEW_ENABLED ? 'enabled' : 'disabled'}`);

  if (config.MONGODB_URI && !process.env.SKIP_DB_CHECK) {
    try {
      await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
      await mongoose.disconnect();
      console.log('[deployment-check] MongoDB: reachable');
    } catch (error) {
      await mongoose.disconnect().catch(() => {});
      console.error('[deployment-check] DATABASE_UNAVAILABLE');
      process.exit(1);
    }
  } else if (config.MONGODB_URI && process.env.SKIP_DB_CHECK) {
    console.log('[deployment-check] MongoDB: connection check skipped (SKIP_DB_CHECK)');
  }
}

run().catch(() => process.exit(1));
