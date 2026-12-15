// Publish bounded, non-secret counts and failing test locations to the checks API.
const fs = require('node:fs');
for (const file of fs.readdirSync('/tmp').filter(n => /^ql_diag_.*\.log$/.test(n))) {
  const data = fs.readFileSync('/tmp/' + file, 'utf8');
  const summary = [...data.matchAll(/^\s*# (tests|pass|fail|cancelled|skipped|todo|duration_ms) ([\d.]+)/gm)]
    .map(m => m[1] + '=' + m[2]);
  const failures = [...data.matchAll(/(?:not ok \d+ - [^\n]{0,120}|=== END [\w.]+ status=(?:TIMEOUT|FAIL)[^\n]*|(?:[\w.]+\.test\.js|[\w.-]+\.spec\.js):\d+:\d+|(?:expected|actual): (?:\d+|true|false)|code: '[A-Z_]+')/g)]
    .map(m => m[0]).filter(line => !/[:@/]{2}|@|[\da-f]{20}|token=|password=/i.test(line));
  const totals = [...data.matchAll(/^\s*(\d+) (passed|failed|skipped|timed out|did not run)\b/gm)].map(m => m[0].trim());
  const details = [...new Set([...summary, ...totals, ...failures])].slice(0, 35);
  if (details.length) console.log('::notice::' + file + ' ' + details.join(' | ').replaceAll('%', '%25'));
}

if (fs.existsSync('/tmp/ql-playwright.json')) {
  const report = JSON.parse(fs.readFileSync('/tmp/ql-playwright.json','utf8'));
  const counts = {};
  function collect(suite) {
    for (const spec of suite.specs || []) {
      for (const t of spec.tests) {
        const project = t.projectName;
        const outcome = t.results.at(-1)?.status || 'missing';
        for (const group of [project, ...(spec.file.includes('accessibility.') ? ['axe'] : [])]) {
          counts[group] ||= {};
          counts[group][outcome] = (counts[group][outcome] || 0) + 1;
        }
      }
    }
    for (const child of suite.suites || []) collect(child);
  }
  report.suites.forEach(collect);
  console.log('::notice::Browser totals ' + JSON.stringify(counts));
}
