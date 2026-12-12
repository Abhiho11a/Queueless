const fs = require('fs');
const files = [
  'src/pages/customer/CustomerAppointmentsPage.jsx',
  'src/pages/customer/RapidJoinPage.jsx',
  'src/pages/customer/ServiceSelectionPage.jsx',
  'src/pages/customer/OrganizationDetailPage.jsx',
  'src/pages/customer/BookAppointmentPage.jsx',
  'src/pages/customer/CustomerHistoryPage.jsx',
  'src/pages/superadmin/OrganizationsSection.jsx',
  'src/layouts/CustomerLayout.jsx',
  'src/pages/customer/MyQueuePage.jsx',
  'src/pages/customer/LiveTicketPage.jsx',
  'src/pages/admin/StaffManagementPage.jsx',
];
const counts = new Map();
const contexts = new Map();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const re = /[-A-Za-z0-9_./:%#\[\]]*_[A-Za-z0-9_./:%#\[\]]*/g;
    let m;
    while ((m = re.exec(line))) {
      const t = m[0];
      if (!t.includes('_')) continue;
      if (/[A-Z]/.test(t)) continue;
      if (t.includes('_id')) continue;
      if (!/^[a-z0-9_:./\[\]%#-]+$/.test(t)) continue;
      counts.set(t, (counts.get(t) || 0) + 1);
      const key = t;
      if (!contexts.has(key)) contexts.set(key, f + ':' + (i + 1) + ': ' + line.trim().slice(0, 140));
    }
  });
}
console.log('distinct:', counts.size);
for (const [t, c] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(c + '\t' + t + '\n\t  ' + contexts.get(t));
}
