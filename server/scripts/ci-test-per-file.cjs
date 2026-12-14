#!/usr/bin/env node
/**
 * Diagnostic: run backend test files one-by-one with bounded timeout.
 * Prints per-file PASS/FAIL/TIMEOUT and duration. Does not weaken tests.
 * Usage: node ci-test-per-file.cjs [file1.test.js file2.test.js ...]
 * If no args, runs all *.test.js in server/tests.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const testsDir = path.resolve(__dirname, '../tests');
const argFiles = process.argv.slice(2).filter(Boolean);
const files = (argFiles.length ? argFiles : fs.readdirSync(testsDir).filter(f => f.endsWith('.test.js'))).sort();
const timeoutMs = Number(process.env.PER_FILE_TIMEOUT_MS || 120000);
const results = [];
const summaryPath = process.env.PER_FILE_SUMMARY_JSON;

function sanitize(text) {
  if (!text) return '';
  return String(text)
    // redact invitation preview tokens/URLs in logs/artifacts
    .replace(/([?&]token=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/("previewUrl"\s*:\s*")[^"]+(")/gi, '$1[REDACTED]$2')
    .replace(/("acceptUrl"\s*:\s*")[^"]*token=[^"]+(")/gi, '$1[REDACTED]$2')
    // redact mongodb credentials if ever present
    .replace(/\/\/([^@/\s]+)@/g, '//***@');
}

for (const file of files) {
  const full = path.isAbsolute(file) ? file : path.join(testsDir, file);
  const name = path.basename(file);
  const start = Date.now();
  console.log(`\n=== START ${name} ===`);
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', full], {
    cwd: path.resolve(__dirname, '..'),
    env: process.env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });
  const durationMs = Date.now() - start;
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
  const status = timedOut ? 'TIMEOUT' : (r.status === 0 ? 'PASS' : 'FAIL');
  const row = { file: name, status, durationMs, exitCode: r.status, signal: r.signal || null, timedOut };
  results.push(row);
  console.log(`=== END ${name} status=${status} durationMs=${durationMs} exit=${r.status} signal=${r.signal || ''} ===`);
  if (summaryPath) {
    try { fs.writeFileSync(summaryPath, JSON.stringify({ partial: true, results }, null, 2)); } catch {}
  }
  if (status !== 'PASS') {
    const out = sanitize((r.stdout || '') + '\n' + (r.stderr || ''));
    const tail = out.split(/\r?\n/).slice(-120).join('\n');
    console.log(`--- TAIL ${name} ---\n${tail}\n--- END TAIL ---`);
  }
}

const summary = {
  total: results.length,
  pass: results.filter(r => r.status === 'PASS').length,
  fail: results.filter(r => r.status === 'FAIL').length,
  timeout: results.filter(r => r.status === 'TIMEOUT').length,
  results,
};
console.log('\n=== PER-FILE SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));
for (const r of results) {
  console.log(`${r.status}\t${r.durationMs}ms\t${r.file}${r.signal ? `\tsignal=${r.signal}` : ''}`);
}
if (summaryPath) {
  try { fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2)); } catch {}
}
if (summary.fail > 0 || summary.timeout > 0) process.exit(1);
