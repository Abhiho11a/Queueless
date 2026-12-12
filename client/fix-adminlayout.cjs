const fs = require('fs');
const p = 'src/layouts/AdminLayout.jsx';
let t = fs.readFileSync(p, 'utf8');
const bad = "                  }`\n              }\n            >";
if (t.includes(bad)) {
  t = t.replace(bad, "                  }`\n                }\n              >");
  fs.writeFileSync(p, t, 'utf8');
  console.log('fixed');
} else {
  console.log('not found');
  // debug
  const idx = t.indexOf("              }\n            >");
  console.log('idx', idx);
  if (idx !== -1) console.log(JSON.stringify(t.slice(idx - 40, idx + 30)));
}
