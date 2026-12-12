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
  ['bg-accent-primary hover:bg-accent-primary/90 text-text-primary', 'bg-accent-primary hover:bg-accent-primary/90 text-white'],
  ['bg-status-success hover:bg-success/90 text-text-primary', 'bg-status-success hover:bg-success/90 text-white'],
  ['bg-accent-primary text-text-primary', 'bg-accent-primary text-white'],
  ['text-amber-600', 'text-amber-700'],
  ['text-slate-500', 'text-slate-600'],
  ['text-slate-400', 'text-slate-600'],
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
  if (t !== before) { fs.writeFileSync(f, t, 'utf8'); changed++; per[f.replace(/\\/g, '/')] = c; }
}
console.log('files changed:', changed);
for (const [f, c] of Object.entries(per).sort((a, b) => b[1] - a[1])) console.log('  ' + c + '\t' + f);
