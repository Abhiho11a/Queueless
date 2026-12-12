const fs=require('fs');
let t=fs.readFileSync('src/pages/admin/QrDeskPage.jsx','utf8');
const reps=[
  ["    <div className=\"p-3 sm:p-4 max-w-7xl mx-auto space-y-2.5\">",
   "    <div className=\"p-3 sm:p-4 xl:p-4 max-w-7xl mx-auto space-y-2\">"],
  [`            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Mode</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">{qrMode === 'service' ? 'Service desk' : 'Branch entrance'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Branch</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">{selectedBranch?.name || '—'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Target</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">
                  {qrMode === 'service' ? (qrData?.service?.name || 'Select a service') : 'All services'}
                </p>
              </div>
            </div>`,
`            <p className="text-[11px] text-text-muted">
              <span className="font-semibold text-text-secondary">Target:</span>{' '}
              {qrMode === 'service' ? (qrData?.service?.name || 'Select a service') : (selectedBranch?.name || 'Branch entrance')}
            </p>`],
  ["className=\"w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 object-contain\"",
   "className=\"w-32 h-32 sm:w-36 sm:h-36 lg:w-40 lg:h-40 xl:w-44 xl:h-44 object-contain\""],
  ["className=\"w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 flex items-center justify-center\"",
   "className=\"w-32 h-32 sm:w-36 sm:h-36 lg:w-40 lg:h-40 xl:w-44 xl:h-44 flex items-center justify-center\""],
  ["          <div className=\"bg-white border border-border-default rounded-2xl p-4 shadow-soft space-y-2.5\">",
   "          <div className=\"bg-white border border-border-default rounded-2xl p-3.5 shadow-soft space-y-2\">"],
  ["          <div className=\"bg-white border border-border-default rounded-2xl px-4 py-3 shadow-soft\">",
   "          <div className=\"bg-white border border-border-default rounded-2xl px-4 py-2.5 shadow-soft\">"],
  [`            <ul className="text-[11px] text-text-secondary space-y-1 list-disc list-inside">
              <li>Print on A4/A5 portrait for best scan distance.</li>
              <li>Use an acrylic stand holder at the counter or entrance.</li>
              <li>Keep the QR well lit and unobstructed for fast camera scans.</li>
            </ul>`,
`            <ul className="text-[11px] text-text-secondary space-y-0.5 list-disc list-inside">
              <li>Print on A4/A5 portrait for best scan distance.</li>
              <li>Use an acrylic stand holder at the counter or entrance.</li>
              <li>Keep the QR well lit and unobstructed for fast camera scans.</li>
            </ul>`],
  ["<div className=\"space-y-2.5 min-w-0\">","<div className=\"space-y-2 min-w-0\">"],
  ["className=\"bg-white rounded-2xl p-4 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden\"",
   "className=\"bg-white rounded-2xl p-3.5 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden\""],
];
for(const [a,b] of reps){ if(!t.includes(a)){ console.log('MISS', a.slice(0,70)); process.exit(1);} t=t.split(a).join(b); }
fs.writeFileSync('src/pages/admin/QrDeskPage.jsx',t,'utf8');
console.log('ok');
