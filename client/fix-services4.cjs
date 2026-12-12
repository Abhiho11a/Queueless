const fs=require('fs');
let t=fs.readFileSync('src/pages/customer/ServiceSelectionPage.jsx','utf8');
t = t.replace(
`            <h1 className="text-3xl sm:text-4xl font-black text-text-primary mb-3 leading-tight">
              Choose Your
              <span className="bg-gradient-to-r from-accent-primary/30 to-text-text-primary/30 bg-clip-text text-transparent">
                Service Desk
              </span>
            </h1>`,
`            <h1 className="text-3xl sm:text-4xl font-black text-text-primary mb-3 leading-tight">
              Choose your{' '}
              <span className="bg-gradient-to-r from-brand-600 to-indigo-600 bg-clip-text text-transparent">service desk</span>
            </h1>`
);

t = t.replace(
`                  className={\`px-4 py-2 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2 \${selectedBranchId === b._id
                      ? 'bg-accent-primary/20 border-accent-primary/40 text-brand-600 shadow-lg shadow-accent-primary/30 ring-2 ring-accent-primary/20'
                      : 'bg-bg-card/60 border-border-default text-text-muted hover:border-border-default/60 hover:text-text-primary hover:bg-bg-card/70'}\n                    }\`}`,
`                  className={\`px-4 py-2 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2 \${selectedBranchId === b._id
                      ? 'bg-brand-600 border-brand-600 text-white shadow-soft'
                      : 'bg-white border-border-default text-text-secondary hover:border-brand-200 hover:text-text-primary hover:bg-brand-50/40'}\n                    }\`}`
);

t = t.replace(
`                  className={\`group relative bg-bg-card/70 hover:bg-bg-card border rounded-3xl p-6 backdrop-blur transition-all duration-300 hover:shadow-elevated hover:-translate-y-1.5 flex flex-col justify-between overflow-hidden \${isClosed
                      ? 'border-border-default/80 opacity-75'
                      : 'border-border-default/90 hover:border-brand-600/50 hover:shadow-brand-600/10'
                    }\`}`,
`                  className={\`group relative bg-white border rounded-3xl p-6 transition-all duration-200 hover:shadow-elevated hover:-translate-y-1 flex flex-col justify-between overflow-hidden \${isClosed
                      ? 'border-border-default opacity-75'
                      : 'border-border-default hover:border-brand-200'
                    }\`}`
);

t = t.replace(
`                    className={\`absolute top-0 inset-x-0 h-0.5 transition-opacity \${isClosed
                        ? 'bg-border-default/50 opacity-50'
                        : 'bg-gradient-to-r from-transparent via-brand-600/60 to-transparent opacity-0 group-hover:opacity-100'
                      }\`}`,
`                    className={\`absolute top-0 inset-x-0 h-0.5 transition-opacity \${isClosed
                        ? 'bg-slate-200 opacity-60'
                        : 'bg-gradient-to-r from-transparent via-brand-500/60 to-transparent opacity-0 group-hover:opacity-100'
                      }\`}`
);

t = t.replace(
`                    <Link
                      to={\`/join/\${slug}/\${s._id}\`}
                      className={\`w-full py-3 rounded-xl text-text-primary text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition transform \${isClosed
                          ? 'bg-bg-card/30 border border-border-default/60 text-text-muted cursor-not-allowed pointer-events-none'
                          : 'bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/25 transition'}
                        \`}
                      >`,
`                    <Link
                      to={\`/join/\${slug}/\${s._id}\`}
                      className={\`w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition \${isClosed
                          ? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed pointer-events-none'
                          : 'bg-brand-600 hover:bg-brand-700 text-white shadow-soft'}
                        \`}
                    >`
);

t = t.replace(
`                        className="w-full py-2.5 rounded-xl bg-bg-card/70 hover:bg-bg-card/80 text-text-primary text-xs font-semibold flex items-center justify-center gap-2 border border-border-default/80 hover:border-border-default/60 transition"`,
`                        className="w-full py-2.5 rounded-xl bg-white hover:bg-bg-secondary text-text-primary text-sm font-semibold flex items-center justify-center gap-2 border border-border-default transition"`
);

// button style for branch - also fix the old bg in button (line 239 in original had bg-bg-card/60)
t = t.replace("from-brand-600/30 to-indigo-600", "from-brand-600 to-indigo-600");
t = t.replace("bg-brand-600/10 border border-brand-600/20", "bg-brand-50 border border-brand-100");
t = t.replace("bg-accent-primary/10 border border-accent-primary/25 text-brand-600", "bg-brand-50 border border-brand-200 text-brand-700");
t = t.replace("text-brand-600 text-xs font-semibold mb-5", "text-brand-700 text-xs font-semibold mb-5");

fs.writeFileSync('src/pages/customer/ServiceSelectionPage.jsx',t,'utf8');
console.log('ok');
