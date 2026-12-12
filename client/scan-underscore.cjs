const fs = require('fs');
const path = require('path');
function walk(d, a = []) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const s = fs.statSync(p);
    if (s.isDirectory()) walk(p, a);
    else if (/\.(jsx|js)$/.test(f)) a.push(p);
  }
  return a;
}
const files = walk('src');
const re = /(?:^|[\s"'`])(?:w|h|mb|mt|ml|mr|mx|my|px|py|pt|pb|pl|pr|gap|space-x|space-y|leading|tracking|translate-x|translate-y|text|bg|border|rounded|top|bottom|left|right)_[0-9]/;
let count = 0;
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((l, i) => {
    if (re.test(l)) { count++; console.log(f.replace(/\\/g, '/') + ':' + (i + 1) + ': ' + l.trim().slice(0, 150)); }
  });
}
console.log('TOTAL LINES:', count);
