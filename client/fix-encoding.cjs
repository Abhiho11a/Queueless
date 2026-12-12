const fs = require('fs');
const path = require('path');

const files = [
  'src/pages/admin/OrganizationSettingsPage.jsx',
  'src/pages/orgworkspace/OperationsSection.jsx',
  'src/pages/admin/CounterManagementPage.jsx',
];

for (const rel of files) {
  const p = path.join(__dirname, rel);
  const buf = fs.readFileSync(p);
  // Detect BOM / UTF-16
  let encoding = 'utf8';
  let out;
  const isUtf16le = buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE;
  const isUtf16be = buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF;
  const hasNulls = buf.includes(0);

  try {
    const text = buf.toString('utf8');
    // Check for replacement chars indicating invalid UTF-8
    const badCount = (text.match(/\uFFFD/g) || []).length;
    console.log(`${rel}: len=${buf.length} hasNulls=${hasNulls} utf16le=${isUtf16le} utf16be=${isUtf16be} badUtf8=${badCount}`);
    if (badCount === 0 && !hasNulls) {
      console.log(`  -> already valid UTF-8, skip`);
      continue;
    }
  } catch (e) {
    console.log(`${rel}: utf8 decode threw`);
  }

  if (isUtf16le) {
    out = buf.toString('utf16le');
    // strip BOM
    out = out.replace(/^\uFEFF/, '');
    fs.writeFileSync(p, out, 'utf8');
    console.log(`  -> converted from UTF-16LE to UTF-8 (${out.length} chars)`);
  } else if (isUtf16be) {
    // swap bytes
    const swapped = Buffer.from(buf);
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const t = swapped[i]; swapped[i] = swapped[i+1]; swapped[i+1] = t;
    }
    out = swapped.toString('utf16le').replace(/^\uFEFF/, '');
    fs.writeFileSync(p, out, 'utf8');
    console.log(`  -> converted from UTF-16BE to UTF-8 (${out.length} chars)`);
  } else {
    // Latin1 fallback: decode as latin1 then re-encode as utf8 (fixes double-encoded / invalid bytes)
    out = buf.toString('latin1');
    fs.writeFileSync(p, out, 'utf8');
    console.log(`  -> converted via latin1->utf8 (${out.length} chars)`);
  }
}
