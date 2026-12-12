const fs = require('fs');
function fix(file, pairs) {
  let t = fs.readFileSync(file, 'utf8');
  for (const [a,b] of pairs) {
    if (!t.includes(a)) { console.log('MISS', file, '=>', a.slice(0,80)); continue; }
    t = t.split(a).join(b);
  }
  fs.writeFileSync(file, t, 'utf8');
  console.log('ok', file);
}

// OrganizationDetailPage: structure + contrast + CTA
fix('src/pages/customer/OrganizationDetailPage.jsx', [
  [`  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <div className="relative w-16 h-16">
          <div className="absolute inset-0 rounded-2xl bg-accent-primary/5 animate-ping" />
          <div className="relative w-16 h-16 rounded-2xl bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse">
            <Loader2 className="w-8 h-8 text-accent-primary animate-spin" />
          </div>
        </div>
        <p className="text-xs text-text-muted/50 font-medium">Resolving tenant branches & active queues...</p>
      </div>
    );
  }`,
`  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-brand-600 animate-spin" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-text-primary">Loading organization</p>
          <p className="text-xs text-text-muted mt-1">Resolving branches and live queue status…</p>
        </div>
      </div>
    );
  }`],
  [`  if (error || !data) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center p-6 text-center">
        <Building2 className="w-12 h-12 text-accent-primary mb-4" />
        <h2 className="text-xl font-bold text-text-primary mb-2">Organization Not Found</h2>
        <p className="text-xs text-text-muted/50 max-w-sm mb-6">{error}</p>
        <Link
          to="/directory"
          className="px-4 py-2 rounded-xl bg-bg-card/60 hover:bg-bg-card/70 text-text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap-2"
        >
          Back to Directory
        </Link>
      </div>
    );
  }`,
`  if (error || !data) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-danger/10 border border-danger/20 flex items-center justify-center">
          <Building2 className="w-7 h-7 text-danger" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-text-primary mb-1">Organization not found</h2>
          <p className="text-sm text-text-muted max-w-sm">{error || 'This organization could not be loaded.'}</p>
        </div>
        <Link
          to="/directory"
          className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 shadow-soft"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Directory
        </Link>
      </div>
    );
  }`],
  [`  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between">
      {/* Header */}
      <header className="border-b border-border-default/80 bg-bg-card/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to="/directory"
            className="flex items-center space-x-2 text-xs font-semibold text-text-muted/40 hover:text-text-primary transition group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Directory</span>
          </Link>
          <div className="flex items-center space-x-3">
            <span className="text-xs font-bold text-accent-primary uppercase tracking-wider px-2.5 py-1 rounded-full bg-accent-primary/10 border border-accent-primary/20">
              {organization.industryType.replace('_', ' ')}
            </span>
          </div>
        </div>
      </header>

      {/* Breadcrumb �?" current location */}
      <div className="border-b border-border-default/40 bg-bg-card/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <Breadcrumb items={[{ label: organization.name }]} />
        </div>
      </div>

      {/* Hero Header */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full space-y-10">
        <div className="relative bg-gradient-to-b from-bg-bg-card/80 to-bg-bg-card/90 border border-border-default/80 rounded-3xl p-8 sm:p-10 shadow-md overflow-hidden backdrop-blur">
          {/* Subtle glow */}
          <div className="absolute top-0 right-0 w-80 h-80 bg-accent-primary/5 rounded-full blur-3xl pointer-events-none" />

          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center space-x-5">
              <div className="w-20 h-20 rounded-2xl bg-bg-card/50 border border-border-default flex items-center justify-center">
                {organization.logoUrl ? (
                  <img src={organization.logoUrl} alt={organization.name} className="w-full h-full object-cover rounded-2xl" />
                ) : (
                  organization.name.charAt(0)
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h1 className="text-2xl sm:text-3xl font-black text-text-primary">
                    {organization.name}
                  </h1>
                  <ShieldCheck className="w-5 h-5 text-status-success" />
                </div>
                <p className="text-xs text-text-muted/40 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-status-success/30 animate-pulse" /> Verified QueueLess Tenant &bull; Virtual Tickets & Appointments Active
                </p>
              </div>
            </div>

            {/* Quick Stat Pill */}
            <div className="flex items-center gap-4 bg-bg-card/50 border border-border-default/60 p-3 rounded-2xl self-start md:self-auto">
              <div className="text-center px-3 border-r border-border-default">
                <span className="text-[10px] uppercase font-bold text-text-muted/50 block">Locations</span>
                <span className="text-base font-bold text-text-primary">{branches.length}</span>
              </div>
              <div className="text-center px-3">
                <span className="text-[10px] uppercase font-bold text-text-muted/50 block">Status</span>
                <span className="text-xs font-bold text-status-success">Open For Queuing</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Branches Selection Section */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-bold text-text-primary flex items-center gap-2">
              <Layers className="w-5 h-5 text-accent-primary" /> Select a Location & Branch
            </h2>
            <p className="text-xs text-text-muted/40 mt-1">
              Choose a branch to see live waiting queues, available desks, and advance booking slots.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {branches.map((branch) => {
            const waiting = branch.totalWaiting || 0;
            const serviceCount = branch.serviceCount || branch.services?.length || 0;
            const isOpen = branch.status === 'ACTIVE';

            return (
              <div
                key={branch._id}
                className={\`group bg-bg-card/70 hover:bg-bg-card border border-border-default/90 hover:border-accent-primary/50 rounded-3xl p-6 backdrop-blur transition-all duration-300 hover:shadow-md hover:shadow-accent-primary/10 hover:-translate-y-1 flex flex-col justify-between\`}
              >
                <div>
                  {/* Branch Title & Code */}
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="font-bold text-text-primary text-lg group-hover:text-accent-primary transition-colors">
                        {branch.name}
                      </h3>
                      <span className="text-[10px] font-mono font-bold text-text-muted/40">
                        BRANCH CODE: {branch.code}
                      </span>
                    </div>
                    <span
                      className={\`px-2.5 py-1 rounded-full text-[10px] font-bold border flex items-center gap-1.5 \${isOpen
                          ? 'bg-accent-primary/10 text-accent-primary border-accent-primary/30'
                          : 'bg-danger/10 text-danger border-danger/30'}\`}
                    >
                      <span className={\`w-1.5 h-1.5 rounded-full \${isOpen ? 'bg-accent-primary/400' : 'bg-danger/400'}\`} />
                      {isOpen ? 'OPEN' : 'CLOSED'}
                    </span>
                  </div>

                  {/* Meta Info */}
                  <div className="space-y-2 text-xs text-text-muted/40 mb-6">
                    {branch.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-text-muted/40" />
                        <span>{branch.phone}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-accent-primary" />
                      <span>Operating Hours: 09:00 - 18:00 (Mon - Sat)</span>
                    </div>
                  </div>

                  {/* Operational Queue Snapshot */}
                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-2xl bg-bg-card/50 border border-border-default/80 mb-6 text-xs">
                    <div>
                      <span className="text-[10px] text-text-muted/50 block uppercase tracking-wider font-semibold">Active Waiting</span>
                      <span className="text-sm font-bold text-text-primary">{waiting} in queue</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-text-muted/50 block uppercase tracking-wider font-semibold">Service Desks</span>
                      <span className="text-sm font-bold text-accent-primary">{serviceCount} Desks Available</span>
                    </div>
                  </div>
                </div>

                <Link
                  to={\`/org/\${slug}/services?branchId=\${branch._id}\`}
                  className="w-full py-3 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-accent-primary/25 transition transform hover:-translate-y-0.5"
                >
                  <span>View Desks & Get Ticket</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-gray-300 py-6 text-center text-sm text-gray-500">
        QueueLess Platform &copy; 2026. All rights reserved.
      </footer>
    </div>
  );`,
`  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col">
      <header className="border-b border-border-default bg-white/90 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to="/directory"
            className="inline-flex items-center gap-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Directory</span>
          </Link>
          <span className="text-xs font-bold text-brand-700 uppercase tracking-wider px-3 py-1 rounded-full bg-brand-50 border border-brand-200">
            {(organization.industryType || 'Organization').replace('_', ' ')}
          </span>
        </div>
      </header>

      <div className="border-b border-border-default bg-bg-secondary/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <Breadcrumb items={[{ label: organization.name }]} />
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex-1 w-full space-y-8">
        <section className="relative bg-white border border-border-default rounded-3xl p-7 sm:p-9 shadow-soft overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-brand-100 rounded-full blur-3xl pointer-events-none -translate-y-1/3 translate-x-1/4" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center overflow-hidden flex-shrink-0 text-brand-700 text-2xl font-black">
                {organization.logoUrl ? (
                  <img src={organization.logoUrl} alt={organization.name} className="w-full h-full object-cover" />
                ) : (
                  organization.name.charAt(0)
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <h1 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight">
                    {organization.name}
                  </h1>
                  <ShieldCheck className="w-5 h-5 text-status-success flex-shrink-0" />
                </div>
                <p className="text-sm text-text-muted flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Verified QueueLess tenant &bull; virtual tickets and appointments active
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0 bg-bg-secondary/70 border border-border-default rounded-2xl self-start md:self-auto">
              <div className="text-center px-5 py-3 border-r border-border-default">
                <span className="text-[10px] uppercase font-bold text-text-muted block tracking-wider">Locations</span>
                <span className="text-lg font-bold text-text-primary">{branches.length}</span>
              </div>
              <div className="text-center px-5 py-3">
                <span className="text-[10px] uppercase font-bold text-text-muted block tracking-wider">Status</span>
                <span className="text-sm font-bold text-status-success">Open for queuing</span>
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="flex items-end justify-between gap-4 mb-5 flex-wrap">
            <div>
              <h2 className="text-xl font-bold text-text-primary flex items-center gap-2">
                <Layers className="w-5 h-5 text-brand-600" />
                Select a branch
              </h2>
              <p className="text-sm text-text-muted mt-1">
                Choose a branch to see live counters, waiting times, and booking options.
              </p>
            </div>
          </div>

          {branches.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border-default bg-white p-10 text-center">
              <div className="w-14 h-14 rounded-2xl bg-bg-secondary border border-border-default flex items-center justify-center mx-auto mb-4">
                <Building2 className="w-7 h-7 text-text-muted" />
              </div>
              <h3 className="text-base font-bold text-text-primary">No branches available</h3>
              <p className="text-sm text-text-muted mt-1">This organization hasn’t published any active branches yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {branches.map((branch) => {
                const waiting = branch.totalWaiting || 0;
                const serviceCount = branch.serviceCount || branch.services?.length || 0;
                const isOpen = branch.status === 'ACTIVE';

                return (
                  <div
                    key={branch._id}
                    className="group bg-white border border-border-default rounded-3xl p-6 shadow-soft hover:shadow-elevated hover:border-brand-200 transition-all duration-200 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div>
                          <h3 className="font-bold text-text-primary text-lg group-hover:text-brand-700 transition-colors">
                            {branch.name}
                          </h3>
                          <span className="text-[11px] font-mono font-semibold text-text-muted">
                            BRANCH CODE: {branch.code}
                          </span>
                        </div>
                        <span
                          className={\`px-2.5 py-1 rounded-full text-[10px] font-bold border inline-flex items-center gap-1.5 \${isOpen
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'}\`}
                        >
                          <span className={\`w-1.5 h-1.5 rounded-full \${isOpen ? 'bg-emerald-500' : 'bg-rose-500'}\`} />
                          {isOpen ? 'OPEN' : 'CLOSED'}
                        </span>
                      </div>

                      <div className="space-y-2 text-sm text-text-secondary mb-5">
                        {branch.phone && (
                          <div className="flex items-center gap-2">
                            <Phone className="w-4 h-4 text-text-muted" />
                            <span>{branch.phone}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-brand-600" />
                          <span>Operating hours: 09:00 - 18:00 (Mon - Sat)</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-bg-secondary/60 border border-border-default mb-5">
                        <div>
                          <span className="text-[10px] text-text-muted block uppercase tracking-wider font-semibold">Active waiting</span>
                          <span className="text-sm font-bold text-text-primary mt-0.5 block">{waiting} in queue</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-text-muted block uppercase tracking-wider font-semibold">Service desks</span>
                          <span className="text-sm font-bold text-brand-700 mt-0.5 block">{serviceCount} available</span>
                        </div>
                      </div>
                    </div>

                    <Link
                      to={\`/org/\${slug}/services?branchId=\${branch._id}\`}
                      className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-soft transition"
                    >
                      <span>View desks &amp; get ticket</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-border-default py-6 text-center text-sm text-text-muted bg-white">
        QueueLess Platform &copy; 2026. All rights reserved.
      </footer>
    </div>
  );`],
]);
