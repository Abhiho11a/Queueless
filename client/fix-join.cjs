const fs=require('fs');
function rep(file, pairs){
  let t=fs.readFileSync(file,'utf8');
  for(const [a,b] of pairs){ if(t.includes(a)) t=t.split(a).join(b); else console.log('MISS',file,a.slice(0,90)); }
  fs.writeFileSync(file,t,'utf8'); console.log('ok',file);
}

rep('src/pages/customer/ServiceSelectionPage.jsx', [
  ["className={`w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition ${isClosed\n                          ? 'bg-bg-card/30 border border-border-default/60 text-text-muted cursor-not-allowed pointer-events-none'\n                          : 'bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/25 transition'}",
   "className={`w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition ${isClosed\n                          ? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed pointer-events-none'\n                          : 'bg-brand-600 hover:bg-brand-700 text-white shadow-soft'}"],
]);

rep('src/pages/customer/RapidJoinPage.jsx', [
  ["text-text-muted/40","text-text-muted"],
  ["text-text-muted/50","text-text-muted"],
  ["text-[9px] text-text-muted mt-0.5","text-[10px] text-text-muted mt-0.5"],
  ["bg-accent-primary/5","bg-brand-100/60"],
  ["border-border-default/80 bg-bg-card/70","border-border-default bg-white/90"],
  ["border-border-default/40 bg-bg-card/40","border-border-default bg-bg-secondary/40"],
  ["bg-bg-card/60 border border-border-default/80 rounded-3xl p-5 sm:p-6 backdrop-blur-xl relative overflow-hidden shadow-md","bg-white border border-border-default rounded-3xl p-5 sm:p-6 relative overflow-hidden shadow-soft"],
  ["bg-bg-card/60 border border-border-default/80 rounded-3xl p-6 shadow-md backdrop-blur","bg-white border border-border-default rounded-3xl p-6 shadow-soft"],
  ["bg-bg-card/60 border border-border-default/80 rounded-3xl p-6 shadow-2xl backdrop-blur relative overflow-hidden","bg-white border border-border-default rounded-3xl p-6 shadow-soft relative overflow-hidden"],
  ["bg-bg-card/40 border border-border-default/60 p-3 rounded-2xl self-start","bg-bg-secondary/70 border border-border-default p-3 rounded-2xl self-start"],
  ["bg-bg-card/40 border border-border-default/60 px-3 py-1.5 rounded-xl","bg-bg-secondary/70 border border-border-default px-3 py-1.5 rounded-xl"],
  ["bg-bg-card/40 border border-border-default/60 rounded-2xl p-3","bg-white border border-border-default rounded-2xl p-3 shadow-soft"],
  ["bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse","bg-brand-100 border border-brand-200 flex items-center justify-center animate-pulse"],
  ["bg-bg-card/30 border border-border-default flex items-center justify-center","bg-brand-100 border border-brand-200 flex items-center justify-center"],
  ["text-accent-primary","text-brand-600"],
  ["bg-accent-primary/10 border border-accent-primary/25 text-brand-600","bg-brand-50 border border-brand-200 text-brand-700"],
  ["bg-accent-primary/10 border border-accent-primary/25","bg-brand-50 border border-brand-200"],
  ["bg-accent-primary/8 border border-accent-primary/20 text-brand-600","bg-brand-50 border border-brand-200 text-brand-700"],
  ["bg-accent-primary/8 border border-accent-primary/20","bg-brand-50 border border-brand-200"],
  ["? 'bg-bg-card/30 border border-border-default/60 text-text-muted cursor-not-allowed'\n                  : 'bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold flex items-center justify-center gap-2.5 shadow-lg shadow-accent-primary/25 transition'}",
   "? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed'\n                  : 'bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold flex items-center justify-center gap-2.5 shadow-soft transition'}"],
  ["bg-bg-card/60 hover:bg-bg-card/70 text-text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap-2","bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 shadow-soft"],
  ["border-t border-border-default/80 bg-bg-primary py-4 text-center text-[11px] text-text-muted","border-t border-border-default bg-white py-4 text-center text-[11px] text-text-muted"],
  ["bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none","w-full bg-white border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 rounded-xl pl-10 pr-4 py-2.5 text-sm"],
  ["w-full bg-white border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 rounded-xl pl-10 pr-4 py-2.5 text-sm w-full bg-white border border-border-default","w-full bg-white border border-border-default"],
]);
