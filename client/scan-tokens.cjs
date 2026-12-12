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

// Extract className="..." / className='...' / className={`...`}
function extractClasses(text) {
  const out = [];
  const re = /className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g;
  let m;
  while ((m = re.exec(text))) {
    const val = m[1] || m[2] || m[3] || '';
    for (const tok of val.split(/\s+/)) {
      if (tok.includes('_')) out.push(tok);
    }
  }
  return out;
}

const tokenCounts = new Map();
const fileHits = [];
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const toks = extractClasses(text);
  if (toks.length) fileHits.push({ file: f.replace(/\\/g, '/'), count: toks.length });
  for (const t of toks) tokenCounts.set(t, (tokenCounts.get(t) || 0) + 1);
}

console.log('=== FILES ===');
for (const h of fileHits.sort((a, b) => b.count - a.count)) console.log(h.count, h.file);
console.log('\n=== DISTINCT TOKENS (' + tokenCounts.size + ') ===');
for (const [t, c] of [...tokenCounts.entries()].sort((a, b) => b[1] - a[1])) console.log(c + '\t' + t);
