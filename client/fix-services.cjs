const fs = require('fs');

function patch(file, pairs) {
  let t = fs.readFileSync(file, 'utf8');
  for (const [a,b] of pairs) {
    if (!t.includes(a)) { console.log('MISS', file); console.log('---', a.slice(0,120)); process.exitCode = 1; return; }
    t = t.split(a).join(b);
  }
  fs.writeFileSync(file, t, 'utf8');
  console.log('ok', file);
}

patch('src/pages/customer/ServiceSelectionPage.jsx', [
  ["              Choose Your\n              <span className=\"bg-gradient-to-r from-accent-primary/30 to-text-text-primary/30 bg-clip-text text-transparent\">\n                Service Desk\n              </span>",
   "              Choose your{' '}\n              <span className=\"bg-gradient-to-r from-brand-600 to-indigo-600 bg-clip-text text-transparent\">\n                service desk\n              </span>"],
  ["text-text-muted/40", "text-text-muted"],
  ["text-text-muted/50", "text-text-muted"],
  ["text-text-primary/30", "text-indigo-600"],
  ["bg-accent-primary/5", "bg-brand-100/60"],
  ["from-bg-bg-card/80 to-bg-bg-card/90", "from-white to-brand-50/40"],
  ["border-border-default/80 bg-bg-card/70", "border-border-default bg-white/90"],
  ["border-border-default/40 bg-bg-card/40", "border-border-default bg-bg-secondary/40"],
  ["bg-bg-card/50 border border-border-default rounded-3xl p-6 flex flex-col gap-4 relative overflow-hidden", "bg-white border border-border-default rounded-3xl p-6 flex flex-col gap-4 relative overflow-hidden shadow-soft"],
  ["bg-bg-card/30 border border-border-default animate-pulse", "bg-bg-secondary border border-border-default animate-pulse"],
  ["bg-bg-card/30 animate-pulse", "bg-bg-secondary animate-pulse"],
  ["bg-bg-card/30/50 animate-pulse", "bg-bg-secondary/80 animate-pulse"],
  ["bg-bg-card/30/60 animate-pulse", "bg-bg-secondary/70 animate-pulse"],
  ["w-14 h-14 rounded-2xl bg-bg-card/40 border border-border-default flex items-center justify-center mb-4 shadow-md shadow-bg-bg-primary/20 animate-pulse", "w-14 h-14 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center mb-4 animate-pulse"],
  ["shadow-md", "shadow-soft"],
  ["hover:shadow-md", "hover:shadow-elevated"],
  ["? 'bg-accent-primary/20 border-accent-primary/40 text-accent-primary shadow-lg shadow-accent-primary/30 ring-2 ring-accent-primary/20'\n                      : 'bg-bg-card/60 border-border-default text-text-muted hover:border-border-default/60 hover:text-text-primary hover:bg-bg-card/70'}",
   "? 'bg-brand-600 border-brand-600 text-white shadow-soft'\n                      : 'bg-white border-border-default text-text-secondary hover:border-brand-200 hover:text-text-primary hover:bg-brand-50/40'}"],
  ["bg-bg-card/30 border border-border-default flex items-center justify-center text-accent-primary font-bold text-xs shadow-sm", "bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-700 font-bold text-xs"],
  ["text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-bg-card text-text-muted border border-border-default", "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-bg-secondary text-text-secondary border border-border-default"],
  ["text-accent-primary", "text-brand-600"],
  ["group-hover:text-brand-600", "group-hover:text-brand-700"],
  ["hover:text-brand-600 transition group", "hover:text-brand-700 transition group"],
  ["hover:text-brand-600 transition truncate", "hover:text-brand-700 transition truncate"],
  ["hover:text-brand-600 transition", "hover:text-brand-700 transition"],
  ["text-brand-600 text-xs font-semibold mb-5", "text-brand-700 text-xs font-semibold mb-5"],
  ["bg-brand-100/60 rounded-full blur-3xl pointer-events-none", "bg-brand-100/70 rounded-full blur-3xl pointer-events-none"],
  ["bg-bg-primary/5 rounded-full blur-3xl pointer-events-none", "bg-indigo-100/60 rounded-full blur-3xl pointer-events-none"],
  ["bg-bg-card/70 hover:bg-bg-card border rounded-3xl p-6 backdrop-blur transition-all duration-300 hover:shadow-elevated hover:-translate-y-1.5 flex flex-col justify-between overflow-hidden ${isClosed\n                      ? 'border-border-default/80 opacity-75'\n                      : 'border-border-default/90 hover:border-brand-600/50 hover:shadow-brand-600/10'\n                    }",
   "bg-white border rounded-3xl p-6 transition-all duration-200 hover:shadow-elevated hover:-translate-y-1 flex flex-col justify-between overflow-hidden ${isClosed\n                      ? 'border-border-default opacity-75'\n                      : 'border-border-default hover:border-brand-200'\n                    }"],
  ["? 'bg-border-default/50 opacity-50'\n                        : 'bg-gradient-to-r from-transparent via-brand-600/60 to-transparent opacity-0 group-hover:opacity-100'",
   "? 'bg-slate-200 opacity-60'\n                        : 'bg-gradient-to-r from-transparent via-brand-500/60 to-transparent opacity-0 group-hover:opacity-100'"],
  ["w-10 h-10 rounded-xl bg-brand-600/10 border border-brand-600/20", "w-10 h-10 rounded-xl bg-brand-50 border border-brand-100"],
  ["bg-bg-card/70 px-2.5 py-1 rounded-full border border-border-default/60", "bg-bg-secondary px-2.5 py-1 rounded-full border border-border-default"],
  ["text-[10px] font-semibold text-text-muted bg-bg-secondary px-2.5 py-1 rounded-full border border-border-default", "text-[10px] font-semibold text-text-secondary bg-bg-secondary px-2.5 py-1 rounded-full border border-border-default"],
  ["font-black text-sm\">{s.prefix}", "font-black text-sm\">{s.prefix}"],
  ["bg-danger/10 text-danger border-danger/20", "bg-rose-50 text-rose-700 border-rose-200"],
  ["bg-warning/10 text-warning border-warning/30", "bg-amber-50 text-amber-700 border-amber-200"],
  ["bg-status-success/10 text-status-success border-status-success/20", "bg-emerald-50 text-emerald-700 border-emerald-200"],
  ["'bg-danger/300'", "'bg-rose-400'"],
  ["'bg-warning/400 animate-pulse'", "'bg-amber-500 animate-pulse'"],
  ["'bg-status-success/400 animate-pulse'", "'bg-emerald-500 animate-pulse'"],
  ["grid grid-cols-3 gap-2 p-3 rounded-2xl bg-bg-card/50 border border-border-default/80 mb-5", "grid grid-cols-3 gap-2 p-4 rounded-2xl bg-bg-secondary/60 border border-border-default mb-5"],
  ["border-x border-border-default", "border-x border-border-default/80"],
  ["text-[9px] uppercase text-text-muted font-semibold tracking-wider\">Waiting", "text-[10px] uppercase text-text-muted font-semibold tracking-wider\">Waiting"],
  ["text-[9px] uppercase text-text-muted font-semibold tracking-wider\">Serving", "text-[10px] uppercase text-text-muted font-semibold tracking-wider\">Serving"],
  ["text-[9px] uppercase text-text-muted font-semibold tracking-wider\">Wait", "text-[10px] uppercase text-text-muted font-semibold tracking-wider\">Wait"],
  ["bg-status-success/10 border border-status-success/20 mb-4", "bg-emerald-50 border border-emerald-200 mb-4"],
  ["text-status-success flex-shrink-0", "text-emerald-700 flex-shrink-0"],
  ["text-xs font-semibold text-status-success", "text-xs font-semibold text-emerald-700"],
  ["? 'bg-bg-card/30 border border-border-default/60 text-text-muted cursor-not-allowed pointer-events-none'\n                          : 'bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/25 transition'}",
   "? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed pointer-events-none'\n                          : 'bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-soft transition'}"],
  ["className=\"w-full py-3 rounded-xl bg-bg-card/70 hover:bg-bg-card/80 text-text-primary text-xs font-semibold flex items-center justify-center gap-2 border border-border-default/80 hover:border-border-default/60 transition\"", "className=\"w-full py-2.5 rounded-xl bg-white hover:bg-bg-secondary text-text-primary text-sm font-semibold flex items-center justify-center gap-2 border border-border-default transition\""],
  ["border-t border-border-default/80 bg-bg-primary py-6 text-center text-[11px] text-text-muted", "border-t border-border-default bg-white py-6 text-center text-[11px] text-text-muted"],
  ["bg-bg-card/50 border border-border-default flex items-center justify-center mb-4", "bg-bg-secondary border border-border-default flex items-center justify-center mb-4"],
  ["px-4 py-2.5 rounded-xl bg-bg-card/60 hover:bg-bg-card/70 text-text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap-2", "px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-soft transition inline-flex items-center gap-2"],
  ["w-full py-3 rounded-xl text-text-primary text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition transform ${isClosed", "w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition ${isClosed"],
]);
