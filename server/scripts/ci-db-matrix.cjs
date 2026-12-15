const { spawnSync } = require('node:child_process');
const path = require('node:path');
const results = [];
for (const probe of 'ABCDEFGHIJ') {
  const start = Date.now();
  const child = spawnSync(process.execPath, [path.join(__dirname, 'ci-db-probe.cjs'), probe], {
    timeout: 12000, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 1024 * 1024
  });
  const log = (child.stdout || '') + (child.stderr || '');
  console.log('--- probe ' + probe + ' ---\n' + log);
  const status = child.error?.code || child.signal || child.status;
  const ok = !child.error && child.status === 0 && !child.signal && log.includes('[probe] completed')
    && log.includes('[ownership] open=none') && !log.includes('[cleanup-error]');
  const summary = [probe, 'exit=' + child.status, 'status=' + status, 'signal=' + child.signal,
    'ms=' + (Date.now() - start), log.match(/\[ownership\].*/)?.[0],
    log.match(/\[cleanup-error\].*/)?.[0], log.match(/\[failure\].*/)?.[0],
    'passLine=' + log.includes('[smoke] PASS')].filter(Boolean).join(' ');
  console.log('::' + (ok ? 'notice' : 'error') + '::' + summary);
  results.push({ probe, ok, summary });
}
if (!results.every(r => r.ok)) process.exitCode = 1;
