const fs = require('fs');
const p = 'src/components/layout/OrganizationProfileMenu.jsx';
let t = fs.readFileSync(p, 'utf8');
const old = "  return (\n    <div className=\"flex items-center gap-4\">";
if (!t.includes(old)) { console.log('no root'); process.exit(1); }
t = t.replace(old, "  return (\n    <div className=\"flex items-center gap-2 sm:gap-4 min-w-0\">");
t = t.replace(
  '      <div className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-bg-card/60 border-border-default/60">',
  '      <div className="hidden md:flex items-center gap-3 px-2.5 lg:px-3 py-1.5 rounded-xl bg-bg-card/60 border border-border-default/60 min-w-0 max-w-full">'
);
t = t.replace(
  `        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-brand-600/90 flex items-center justify-center text-xs font-bold text-white">`,
  `        <div className="hidden lg:flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-brand-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">`
);
t = t.replace('<p className="text-xs font-bold text-text-primary truncate">', '<p className="text-xs font-bold text-text-primary truncate max-w-[140px]">');
t = t.replace('<p className="text-[10px] text-text-secondary truncate">', '<p className="text-[10px] text-text-secondary truncate max-w-[140px]">');
t = t.replace(
  `        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setDropdownOpen(!dropdownOpen)}>
          <div className="hidden md:flex flex-col items-end text-right">
            <p className="text-xs font-bold text-text-primary">{user?.name}</p>
            <p className="text-[10px] text-text-secondary">{user?.email}</p>
          </div>
          <div className="w-8 h-8 rounded-full bg-brand-600/90 flex items-center justify-center text-xs font-bold text-white border border-white/10">
            {initials}
          </div>
          <ChevronDown className="w-3 h-3 text-text-secondary" />
        </div>`,
  `        <button
          type="button"
          className="flex items-center gap-2 min-w-0"
          onClick={() => setDropdownOpen(!dropdownOpen)}
          aria-label="Open profile menu"
        >
          <div className="hidden xl:flex flex-col items-end text-right min-w-0">
            <p className="text-xs font-bold text-text-primary truncate max-w-[160px]">{user?.name}</p>
            <p className="text-[10px] text-text-secondary truncate max-w-[160px]">{user?.email}</p>
          </div>
          <div className="w-8 h-8 rounded-full bg-brand-600 flex items-center justify-center text-xs font-bold text-white border border-white/10 flex-shrink-0">
            {initials}
          </div>
          <ChevronDown className="w-3 h-3 text-text-secondary flex-shrink-0" />
        </button>`
);
fs.writeFileSync(p, t, 'utf8');
console.log('ok');
