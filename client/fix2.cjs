const fs = require('fs');
const path = require('path');

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (/\.(jsx|js)$/.test(name)) acc.push(p);
  }
  return acc;
}

const files = walk('src');
const log = {};
const bump = (k, n) => { if (n) log[k] = (log[k] || 0) + n; };

for (const file of files) {
  let text = fs.readFileSync(file, 'utf8');
  const before = text;

  // Fix 1: standalone design-token names missing their prefix (invalid utilities)
  const tokenMap = [
    ['text-primary', 'text-text-primary'],
    ['text-secondary', 'text-text-secondary'],
    ['text-muted', 'text-text-muted'],
    ['bg-primary', 'bg-bg-primary'],
    ['bg-secondary', 'bg-bg-secondary'],
    ['bg-card', 'bg-bg-card'],
    ['bg-surface', 'bg-bg-surface'],
    ['border-default', 'border-border-default'],
    ['border-soft', 'border-border-soft'],
  ];
  for (const [from, to] of tokenMap) {
    // only when NOT already prefixed by text-/bg-/border-
    const re = new RegExp(`(?<!text-)(?<!bg-)(?<!border-)\\b${from}\\b`, 'g');
    const m = text.match(re);
    if (m) { text = text.replace(re, to); bump(`token:${from}`, m.length); }
  }

  // Fix 2: dark solid backgrounds paired with dark text -> white text.
  // Process line-by-line so we only touch the exact class string.
  const solidDark = /(?<!:)bg-(brand|emerald|indigo|violet|purple|rose|red)-(?:500|600|700)(?:\/(?:[5-9]\d|100))?(?![\w-])/;
  text = text.split(/\r?\n/).map((line) => {
    if (solidDark.test(line) && /\btext-text-primary\b/.test(line)) {
      const n = (line.match(/\btext-text-primary\b/g) || []).length;
      bump('darkbtn:text-primary->white', n);
      return line.replace(/\btext-text-primary\b/g, 'text-white');
    }
    return line;
  }).join('\n');

  if (text !== before) fs.writeFileSync(file, text, 'utf8');
}

const total = Object.values(log).reduce((a, b) => a + b, 0);
console.log('total:', total);
console.log(JSON.stringify(Object.entries(log).sort((a,b)=>b[1]-a[1]), null, 0));
