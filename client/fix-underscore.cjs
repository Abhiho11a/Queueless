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

const SPECIAL = {
  py_2_5: 'py-2.5',
  px_2_5: 'px-2.5',
  py_0_5: 'py-0.5',
  'py_0.2': 'py-0.5',
  mt_0_5: 'mt-0.5',
  text_text_muted_600: 'text-text-muted',
  'text_text-muted_600': 'text-text-muted',
  'text_text-muted-var': 'text-text-muted',
  text_text_primary_600: 'text-text-primary',
  placeholder_text_muted_500: 'placeholder:text-text-muted',
  font_senior: 'font-semibold',
  backdrop_bluer: 'backdrop-blur',
  text_danger_400: 'text-danger',
  text_brand_300: 'text-brand-700',
  'sm_text-sm': 'sm:text-sm',
};

// Extract class tokens from className attributes (string / template literal).
function extractClassTokens(text) {
  const out = [];
  const re = /className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/g;
  let m;
  while ((m = re.exec(text))) {
    const val = m[1] || m[2] || m[3] || '';
    for (let raw of val.split(/\s+/)) {
      raw = raw.replace(/^['"{}]+/, '').replace(/['"{}]+$/, '');
      if (!raw.includes('_')) continue;
      if (/[A-Z]/.test(raw)) continue; // OBJECT / constants
      if (raw.includes('_id')) continue; // member._id expressions
      if (!/^[a-z0-9_:./\[\]%#-]+$/.test(raw)) continue;
      out.push(raw);
    }
  }
  return out;
}

const files = walk('src');
const tokenSet = new Set(Object.keys(SPECIAL));
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  for (const t of extractClassTokens(text)) tokenSet.add(t);
}

const MAP = {};
for (const t of tokenSet) {
  const fixed = SPECIAL[t] || t.replace(/_/g, '-');
  if (fixed !== t) MAP[t] = fixed;
}

// Combined regex, longest tokens first so composite tokens win.
const keys = Object.keys(MAP).sort((a, b) => b.length - a.length);
const BOUND = '[A-Za-z0-9_.\\/\\[\\]%#-]';
const re = new RegExp('(?<!' + BOUND + ')(' + keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?!' + BOUND + ')', 'g');

let totalFiles = 0;
let totalSubs = 0;
const perFile = [];
for (const f of files) {
  let text = fs.readFileSync(f, 'utf8');
  const before = text;
  text = text.replace(/rounded_ xl/g, 'rounded-xl');
  let count = 0;
  text = text.replace(re, (m) => {
    count++;
    return MAP[m];
  });
  if (text !== before) {
    fs.writeFileSync(f, text, 'utf8');
    totalFiles++;
    totalSubs += count;
    perFile.push({ file: f.replace(/\\/g, '/'), count });
  }
}

console.log('Map entries:', keys.length);
console.log('Files changed:', totalFiles, '| token substitutions:', totalSubs);
for (const p of perFile.sort((a, b) => b.count - a.count)) console.log('  ' + p.count + '\t' + p.file);
