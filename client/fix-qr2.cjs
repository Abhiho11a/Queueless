const fs=require('fs');
let t=fs.readFileSync('src/pages/admin/QrDeskPage.jsx','utf8');
const reps=[
  [`    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">`,
   `    <div className="p-4 sm:p-5 max-w-7xl mx-auto space-y-3">`],
  [`      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
            <h1 className="text-xl sm:text-2xl font-black text-text-primary tracking-tight">QR Ticket Stand & Kiosks</h1>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary">
            Generate and print QR codes for counters, entrance kiosks, and waiting areas.
          </p>
        </div>`,
`      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
            <h1 className="text-xl font-black text-text-primary tracking-tight">QR Ticket Stand & Kiosks</h1>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Generate and print QR codes for counters, entrance kiosks, and waiting areas.
          </p>
        </div>`],
  [`      <div className="bg-white border border-border-default rounded-2xl p-4 shadow-soft">`,
   `      <div className="bg-white border border-border-default rounded-2xl p-3 shadow-soft">`],
  [`      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-4 items-start">`,
   `      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-3 items-start">`],
  [`        <div
          id="printable-kiosk-stand"
          className="bg-white rounded-3xl p-5 sm:p-6 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden"
        >`,
`        <div
          id="printable-kiosk-stand"
          className="bg-white rounded-3xl p-4 sm:p-5 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden"
        >`],
  [`          <div className="pt-1 mb-3">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 block mb-1">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-text-primary leading-tight">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-[11px] text-text-muted mt-1">`,
`          <div className="pt-1 mb-2">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 block mb-0.5">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-lg sm:text-xl font-black text-text-primary leading-tight">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-[11px] text-text-muted mt-0.5">`],
  [`          <div className="my-2 p-3 bg-white border border-border-default rounded-2xl shadow-inner inline-block">
            {qrData?.qrDataUrl ? (
              <img
                src={qrData.qrDataUrl}
                alt="Scan to Join Queue"
                className="w-44 h-44 sm:w-52 sm:h-52 xl:w-56 xl:h-56 object-contain"
              />
            ) : (
              <div className="w-44 h-44 sm:w-52 sm:h-52 xl:w-56 xl:h-56 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              </div>
            )}
          </div>`,
`          <div className="my-1.5 p-2.5 bg-white border border-border-default rounded-2xl shadow-inner inline-block">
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
          </div>`],
  [`          <div className="space-y-2 max-w-sm mt-2">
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
`          <div className="space-y-1.5 max-w-sm mt-1.5">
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
          </div>`],
  [`        <div className="space-y-4 min-w-0">`,
   `        <div className="space-y-3 min-w-0">`],
  [`          <div className="bg-white border border-border-default rounded-2xl p-4 sm:p-5 shadow-soft space-y-3">`,
   `          <div className="bg-white border border-border-default rounded-2xl p-4 shadow-soft space-y-3">`],
  [`          <div className="bg-white border border-border-default rounded-2xl p-4 sm:p-5 shadow-soft">`,
   `          <div className="bg-white border border-border-default rounded-2xl p-4 shadow-soft">`],
];
for (const [a,b] of reps){ if(!t.includes(a)){ console.log('MISS', a.slice(0,60)); process.exit(1);} t=t.split(a).join(b); }
fs.writeFileSync('src/pages/admin/QrDeskPage.jsx',t,'utf8');
console.log('ok');
