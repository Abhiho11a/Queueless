const fs = require('fs');
const path = require('path');
function walk(d, a = []) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const s = fs.statSync(p);
    if (s.isDirectory() && f !== 'node_modules') walk(p, a);
    else if (/\.jsx$/.test(f)) a.push(p);
  }
  return a;
}
const files = walk('src');
const report = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const known = new Set(['React', 'Fragment', 'Component', 'Suspense']);
  // import X from '...'
  for (const m of text.matchAll(/^import\s+([A-Za-z_$][\w$]*)\s*(?:,|from)/gm)) known.add(m[1]);
  // import { a, b as c }
  for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from/g)) {
    for (const part of m[1].split(',')) {
      const id = part.trim().split(/\s+as\s+/).pop().trim();
      if (id) known.add(id);
    }
  }
  // local declarations
  for (const m of text.matchAll(/(?:function|const|let|var|class)\s+([A-Z][\w$]*)/g)) known.add(m[1]);
  // destructured const [X, Y] / { X, Y }
  for (const m of text.matchAll(/(?:const|let|var)\s*[\[{]([^}\]]+)[\]}]\s*=/g)) {
    for (const part of m[1].split(',')) {
      const id = part.trim().split(/[:\s]/).pop().trim();
      if (/^[A-Z][\w$]*$/.test(id)) known.add(id);
    }
  }
  // JSX tags
  const used = new Set();
  for (const m of text.matchAll(/<\s*([A-Z][\w$]*)[\s/>]/g)) used.add(m[1]);
  for (const m of text.matchAll(/<\/\s*([A-Z][\w$]*)\s*>/g)) used.add(m[1]);
  const missing = [...used].filter((u) => !known.has(u));
  if (missing.length) report.push({ file: file.replace(/\\/g, '/'), missing });
}
console.log('files with suspicious undefined components:', report.length);
for (const r of report) console.log(r.file + ' -> ' + r.missing.join(', '));
