const fs = require('fs');
const path = require('path');
function walk(d, a = []) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const s = fs.statSync(p);
    if (s.isDirectory()) walk(p, a);
    else if (/\.jsx$/.test(f)) a.push(p);
  }
  return a;
}
const REPL = [
  ['text-emerald-600', 'text-emerald-700'],
  ['bg-emerald-600', 'bg-emerald-700'],
  ['hover:bg-emerald-500', 'hover:bg-emerald-600'],
  ['text-danger/80', 'text-danger'],
  ['text-danger/60', 'text-danger'],
  ['text-status-success/80', 'text-status-success'],
  ['text-accent-primary/60', 'text-accent-primary'],
  ['text-accent-primary/80', 'text-accent-primary'],
  ['text-success/80', 'text-success'],
  ['text-warning/80', 'text-warning'],
];
let changed = 0;
const per = {};
for (const f of walk('src')) {
  let t = fs.readFileSync(f, 'utf8');
  const before = t;
  let c = 0;
  for (const [a, b] of REPL) {
    const parts = t.split(a);
    if (parts.length > 1) { c += parts.length - 1; t = parts.join(b); }
  }
  if (t !== before) {
    fs.writeFileSync(f, t, 'utf8');
    changed++;
    per[f.replace(/\\/g, '/')] = c;
  }
}
console.log('files changed:', changed);
for (const [f, c] of Object.entries(per).sort((a, b) => b[1] - a[1])) console.log('  ' + c + '\t' + f);
