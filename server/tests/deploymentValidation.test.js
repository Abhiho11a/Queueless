const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.resolve(__dirname, '../scripts/validateDeploymentConfig.js');

const baseEnv = {
  ...process.env,
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://ci-test-user:ci-test-pass@ci-test-cluster.example.net/queueless_test?retryWrites=true&w=majority',
  JWT_SECRET: 'ci_test_jwt_secret_queueless_not_for_production_do_not_use_in_production',
  CLIENT_URL: 'https://queueless-ci-test.netlify.app',
  CORS_ORIGIN: 'https://queueless-ci-test.netlify.app',
};

test('validateDeploymentConfig: SKIP_DB_CHECK skips only DB connectivity probe', () => {
  const r = spawnSync(process.execPath, [script], {
    env: { ...baseEnv, SKIP_DB_CHECK: 'true' },
    encoding: 'utf8',
    timeout: 30000,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  assert.equal(r.status, 0, out);
  assert.match(out, /MongoDB: connection check skipped \(SKIP_DB_CHECK\)/);
  assert.match(out, /Environment: valid/);
});

test('validateDeploymentConfig: without SKIP_DB_CHECK unreachable DB fails', () => {
  const r = spawnSync(process.execPath, [script], {
    env: { ...baseEnv, SKIP_DB_CHECK: '' },
    encoding: 'utf8',
    timeout: 30000,
  });
  const out = (r.stdout || '') + (r.stderr || '');
  assert.notEqual(r.status, 0, out);
  assert.match(out, /DATABASE_UNAVAILABLE/);
});
