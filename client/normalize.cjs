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
const colors = ['brand','indigo','blue','cyan','teal','emerald','rose','red','amber','orange','purple','violet','pink','sky'];

const log = {};
const bump = (key, count) => { log[key] = (log[key] || 0) + count; };

function replaceAll(text, from, to) {
  const c = text.split(from).length - 1;
  if (c) { bump(from, c); return text.split(from).join(to); }
  return text;
}

for (const file of files) {
  let text = fs.readFileSync(file, 'utf8');
  const before = text;

  // 1) Malformed variant prefixes (missing colon) -> valid Tailwind variants
  for (const from of ['focus-border-','focus-ring-','focus-bg-','focus-text-','placeholder-text-','placeholder-bg-','hover-text-','hover-bg-','hover-border-','hover-shadow-','active-bg-','disabled-bg-']) {
    const to = from.replace(/^(focus|placeholder|hover|active|disabled)-/, '$1:');
    text = replaceAll(text, from, to);
  }

  // 2) Dark-surface leftovers -> light tokens
  text = replaceAll(text, 'hover:bg-slate-800', 'hover:bg-bg-secondary');
  text = replaceAll(text, 'border-t border-slate-800', 'border-t border-border-default');
  text = replaceAll(text, 'border border-slate-700/80', 'border border-border-default');
  text = replaceAll(text, 'from-slate-800 via-slate-700/60 to-slate-800', 'from-transparent via-border-default to-transparent');
  text = replaceAll(text, 'bg-slate-900', 'bg-bg-card');
  text = replaceAll(text, 'bg-slate-950', 'bg-bg-secondary');
  text = replaceAll(text, 'border-slate-800', 'border-border-default');
  text = replaceAll(text, 'border-slate-700', 'border-border-default');

  // 3) Pastel text -> darker shades readable on light backgrounds
  text = replaceAll(text, 'text-slate-300', 'text-slate-600');
  text = replaceAll(text, 'text-slate-400', 'text-slate-500');
  for (const c of colors) {
    text = replaceAll(text, `text-${c}-300`, `text-${c}-600`);
    text = replaceAll(text, `text-${c}-400`, `text-${c}-600`);
  }

  if (text !== before) fs.writeFileSync(file, text, 'utf8');
}

const total = Object.values(log).reduce((a, b) => a + b, 0);
console.log('total replacements:', total);
console.log(JSON.stringify(Object.entries(log).sort((a,b)=>b[1]-a[1]), null, 0));
