const fs=require('fs');
let t=fs.readFileSync('src/pages/admin/QrDeskPage.jsx','utf8');
const reps=[
  ["    <div className=\"p-4 sm:p-5 max-w-7xl mx-auto space-y-3\">",
   "    <div className=\"p-3 sm:p-4 max-w-7xl mx-auto space-y-2.5\">"],
  [`      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
            <h1 className="text-xl font-black text-text-primary tracking-tight">QR Ticket Stand & Kiosks</h1>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Generate and print QR codes for counters, entrance kiosks, and waiting areas.
          </p>
        </div>`,
`      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
            <h1 className="text-lg sm:text-xl font-black text-text-primary tracking-tight">QR Ticket Stand &amp; Kiosks</h1>
            <span className="hidden sm:inline text-xs text-text-muted">— print or share a scan-to-join QR.</span>
          </div>
        </div>`],
  ["      <div className=\"bg-white border border-border-default rounded-2xl p-3 shadow-soft\">",
   "      <div className=\"bg-white border border-border-default rounded-2xl px-3 py-2.5 shadow-soft\">"],
  ["      <div className=\"grid grid-cols-1 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-3 items-start\">",
   "      <div className=\"grid grid-cols-1 xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)] gap-2.5 items-start\">"],
  ["className=\"bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden\"",
   "className=\"bg-white rounded-2xl p-4 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden\""],
  [`          <div className="pt-1 mb-2">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 block mb-0.5">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-lg sm:text-xl font-black text-text-primary leading-tight">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-[11px] text-text-muted mt-0.5">`,
`          <div className="pt-1 mb-1.5">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 block">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-lg font-black text-text-primary leading-tight mt-0.5">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-[11px] text-text-muted">`],
  [`          <div className="my-1.5 p-2.5 bg-white border border-border-default rounded-2xl shadow-inner inline-block">
            {qrData?.qrDataUrl ? (
              <img
                src={qrData.qrDataUrl}
                alt="Scan to Join Queue"
                className="w-40 h-40 sm:w-44 sm:h-44 xl:w-48 xl:h-48 object-contain"
              />
            ) : (
              <div className="w-40 h-40 sm:w-44 sm:h-44 xl:w-48 xl:h-48 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              </div>
            )}
          </div>`,
`          <div className="my-1 p-2 bg-white border border-border-default rounded-2xl shadow-inner inline-block">
            {qrData?.qrDataUrl ? (
              <img
                src={qrData.qrDataUrl}
                alt="Scan to Join Queue"
                className="w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 object-contain"
              />
            ) : (
              <div className="w-36 h-36 sm:w-40 sm:h-40 xl:w-44 xl:h-44 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              </div>
            )}
          </div>`],
  [`          <div className="space-y-1.5 max-w-sm mt-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>No app required &bull; zero waiting in line</span>
            </div>
            <p className="text-sm font-semibold text-text-primary leading-snug">
              Scan with your phone camera to get an instant live digital token.
            </p>
            <p className="text-[11px] text-text-muted">
              Get live on-screen updates when your counter is ready.
            </p>
          </div>`,
`          <div className="space-y-1 max-w-sm mt-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-semibold">
              <Sparkles className="w-3 h-3" />
              <span>No app required &bull; zero waiting in line</span>
            </div>
            <p className="text-[13px] font-semibold text-text-primary leading-snug">
              Scan with your phone camera to get an instant digital token.
            </p>
            <p className="text-[11px] text-text-muted">Live on-screen updates when your counter is ready.</p>
          </div>`],
  ["        <div className=\"space-y-3 min-w-0\">","        <div className=\"space-y-2.5 min-w-0\">"],
  ["          <div className=\"bg-white border border-border-default rounded-2xl p-4 shadow-soft space-y-3\">",
   "          <div className=\"bg-white border border-border-default rounded-2xl p-4 shadow-soft space-y-2.5\">"],
  [`            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
                <QrCode className="w-4 h-4 text-brand-600" />
              </div>
              <div>
                <h3 className="font-bold text-text-primary text-sm">Direct link & kiosk URL</h3>
                <p className="text-[11px] text-text-muted">Share by SMS/WhatsApp or open on an entrance tablet.</p>
              </div>
            </div>`,
`            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
                <QrCode className="w-4 h-4 text-brand-600" />
              </div>
              <div>
                <h3 className="font-bold text-text-primary text-sm">Direct link & kiosk URL</h3>
                <p className="text-[11px] text-text-muted">Share by SMS/WhatsApp or open on an entrance tablet.</p>
              </div>
            </div>`],
  [`            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Mode</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5">{qrMode === 'service' ? 'Service desk' : 'Branch entrance'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Branch</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">{selectedBranch?.name || '—'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Target</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">
                  {qrMode === 'service' ? (qrData?.service?.name || 'Select a service') : 'All services'}
                </p>
              </div>
            </div>`,
`            <div className="grid grid-cols-3 gap-2">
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
            </div>`],
  [`          <div className="bg-white border border-border-default rounded-2xl p-4 shadow-soft">
            <h4 className="font-bold text-text-primary text-sm mb-2">Printing tips</h4>
            <ul className="text-[11px] text-text-secondary space-y-1.5 list-disc list-inside">
              <li>Print on A4/A5 portrait for best scan distance.</li>
              <li>Use an acrylic stand holder at the counter or entrance.</li>
              <li>Keep the QR well lit and unobstructed for fast camera scans.</li>
            </ul>
          </div>`,
`          <div className="bg-white border border-border-default rounded-2xl px-4 py-3 shadow-soft">
            <h4 className="font-bold text-text-primary text-sm mb-1.5">Printing tips</h4>
            <ul className="text-[11px] text-text-secondary space-y-1 list-disc list-inside">
              <li>Print on A4/A5 portrait for best scan distance.</li>
              <li>Use an acrylic stand holder at the counter or entrance.</li>
              <li>Keep the QR well lit and unobstructed for fast camera scans.</li>
            </ul>
          </div>`],
];
for(const [a,b] of reps){ if(!t.includes(a)){ console.log('MISS', a.slice(0,70)); process.exit(1);} t=t.split(a).join(b); }
fs.writeFileSync('src/pages/admin/QrDeskPage.jsx',t,'utf8');
console.log('ok');
