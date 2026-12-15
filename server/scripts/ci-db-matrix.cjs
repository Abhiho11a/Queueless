const { spawnSync } = require('node:child_process');
const path = require('node:path');
const results = [];
for (const probe of 'ABCDEFGHIJJJ') {
  const label = probe === 'J' ? 'J' + (results.length - 8) : probe;
  const start = Date.now();
  const child = spawnSync(process.execPath, [path.join(__dirname, 'ci-db-probe.cjs'), probe], {
    timeout: 12000, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 1024 * 1024
  });
  const log = (child.stdout || '') + (child.stderr || '');
  console.log('--- probe ' + probe + ' ---\n' + log);
  const status = child.error?.code || child.signal || child.status;
  const ok = !child.error && child.status === 0 && !child.signal && log.includes('[probe] completed')
    && log.includes('[ownership] open=none') && !log.includes('[cleanup-error]');
  const evidence = probe !== 'J' || ['replica set ok','CRUD ok','TRANSACTION ok','session ended','cleanup ok','PASS']
    .every(marker => log.includes('[smoke] ' + marker)) && log.includes('"stage":"drop-complete"') && log.includes('"stage":"disconnect-complete"');
  const summary = [label, 'exit=' + child.status, 'status=' + status, 'signal=' + child.signal,
    'ms=' + (Date.now() - start), log.match(/\[ownership\].*/)?.[0],
    log.match(/\[cleanup-error\].*/)?.[0], log.match(/\[failure\].*/)?.[0],
    'evidence=' + evidence].filter(Boolean).join(' ');
  console.log(summary);
  results.push({ probe, ok: ok && evidence, summary });
}
const passed = results.every(r => r.ok);
console.log('::' + (passed ? 'notice' : 'error') + '::' + results.map(r => r.summary).join(' | '));
if (!passed) process.exitCode = 1;
