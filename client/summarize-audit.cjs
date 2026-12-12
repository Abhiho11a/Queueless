const fs = require('fs');
const vp = process.argv[2] || 'desktop';
const data = JSON.parse(fs.readFileSync(`qa-audit-${vp}.json`, 'utf8'));

function line(label, item) {
  const a = item.audit || {};
  const flags = [];
  if (item.redirected) flags.push('REDIRECT->' + item.url);
  if (item.navErr) flags.push('NAVERR:' + item.navErr);
  if (item.errors && item.errors.length) flags.push('ERR:' + item.errors.join(' | '));
  if (a.badClassCount) flags.push('BADCLASS:' + a.badClassCount);
  if (a.darkCount) flags.push('DARK:' + a.darkCount);
  if (a.overflowCount) flags.push('OVERFLOW:' + a.overflowCount);
  if (a.lowCount) flags.push('LOW:' + a.lowCount);
  if (a.textLen !== undefined && a.textLen < 40) flags.push('NEARLY_EMPTY:' + a.textLen);
  console.log(`${label} ${item.route}  [len=${a.textLen ?? '?'}${flags.length ? ']  ' + flags.join('  ') : ']'}`);
  if (a.badClass && a.badClass.length) for (const b of a.badClass.slice(0, 4)) console.log('    bad:', b.cls, '|', b.text);
  if (a.dark && a.dark.length) for (const d of a.dark.slice(0, 3)) console.log('    dark:', d.bg, d.tag, d.cls);
  if (a.overflow && a.overflow.length) for (const o of a.overflow.slice(0, 3)) console.log('    overflow:', o.tag, 'right=' + o.right, 'w=' + o.w, o.cls);
  if (a.low && a.low.length) for (const l of a.low.slice(0, 6)) console.log('    low:', l.ratio, l.fg, 'on', l.bg, `(${l.size}px)`, JSON.stringify(l.text), l.cls);
}

console.log('===== PUBLIC =====');
for (const p of data.public) line('public', p);
for (const [role, arr] of Object.entries(data.roles)) {
  console.log('\n===== ' + role.toUpperCase() + ' =====');
  for (const item of arr) line(role, item);
}
