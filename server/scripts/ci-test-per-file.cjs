#!/usr/bin/env node
/**
 * Diagnostic: run backend test files one-by-one with bounded timeout.
 * Prints per-file PASS/FAIL/TIMEOUT and duration. Does not weaken tests.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const testsDir = path.resolve(__dirname, '../tests');
const files = fs.readdirSync(testsDir).filter(f => f.endsWith('.test.js')).sort();
const timeoutMs = Number(process.env.PER_FILE_TIMEOUT_MS || 120000);
const results = [];

for (const file of files) {
  const full = path.join(testsDir, file);
  const start = Date.now();
  console.log(`\n=== START ${file} ===`);
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', full], {
    cwd: path.resolve(__dirname, '..'),
    env: process.env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });
  const durationMs = Date.now() - start;
  const timedOut = r.error && r.error.code === 'ETIMEDOUT';
  const status = timedOut ? 'TIMEOUT' : (r.status === 0 ? 'PASS' : 'FAIL');
  results.push({ file, status, durationMs, exitCode: r.status, signal: r.signal });
  console.log(`=== END ${file} status=${status} durationMs=${durationMs} exit=${r.status} signal=${r.signal || ''} ===`);
  if (status !== 'PASS') {
    const out = (r.stdout || '') + '\n' + (r.stderr || '');
    const tail = out.split(/\r?\n/).slice(-80).join('\n');
    console.log(`--- TAIL ${file} ---\n${tail}\n--- END TAIL ---`);
  }
}

const summary = {
  total: results.length,
  pass: results.filter(r => r.status === 'PASS').length,
  fail: results.filter(r => r.status === 'FAIL').length,
  timeout: results.filter(r => r.status === 'TIMEOUT').length,
};
console.log('\n=== PER-FILE SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));
for (const r of results) {
  console.log(`${r.status}\t${r.durationMs}ms\t${r.file}`);
}
if (summary.fail > 0 || summary.timeout > 0) process.exit(1);
