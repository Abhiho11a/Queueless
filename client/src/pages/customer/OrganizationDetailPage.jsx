import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { organizationApi } from '../../api/organization.api';
import Breadcrumb from '../../components/common/Breadcrumb';
import {
  Building2,
  Clock,
  ArrowLeft,
  Loader2,
  ShieldCheck,
  Layers,
  Users,
  Ticket,
} from 'lucide-react';

export default function OrganizationDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        setLoading(true);
        const res = await organizationApi.getBySlug(slug);
        setData(res.data);
      } catch (err) {
        setError(err.message || 'Failed to load organization details.');
      } finally {
        setLoading(false);
      }
    };
    fetchDetail();
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-indigo-50 text-text-primary flex flex-col items-center justify-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-indigo-100 border border-indigo-200 flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold text-text-primary">Loading organization</p>
          <p className="text-xs text-text-muted mt-1">Resolving counters and live queue status…</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-indigo-50 text-text-primary flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center">
          <Building2 className="w-7 h-7 text-rose-600" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-text-primary mb-1">Organization not found</h2>
          <p className="text-sm text-text-muted max-w-sm">{error || 'This organization could not be loaded.'}</p>
        </div>
        <Link
          to="/directory"
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 shadow-soft"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Directory
        </Link>
      </div>
    );
  }

  const { organization, counters = [] } = data;
  const activeCounters = counters.filter((c) => c.status === 'ACTIVE');
  const totalWaiting = counters.reduce((sum, c) => sum + (c.waitingCount || 0), 0);

  return (
    <div className="min-h-screen bg-indigo-50 text-text-primary flex flex-col">
      <header className="border-b border-indigo-100 bg-white/90 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to="/directory"
            className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 transition group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Directory</span>
          </Link>
          <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200">
            {(organization.industryType || 'Organization').replace('_', ' ')}
          </span>
        </div>
      </header>

      <div className="border-b border-indigo-100 bg-white/80 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <Breadcrumb items={[{ label: organization.name }]} />
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex-1 w-full space-y-8">
        {/* Organization Header */}
        <section className="relative bg-white border border-indigo-100 rounded-3xl p-7 sm:p-9 shadow-soft overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-indigo-100 rounded-full blur-3xl pointer-events-none -translate-y-1/3 translate-x-1/4" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center overflow-hidden flex-shrink-0 text-indigo-700 text-2xl font-black">
                {organization.logoUrl ? (
                  <img src={organization.logoUrl} alt={organization.name} className="w-full h-full object-cover" />
                ) : (
                  (organization.name || 'O').charAt(0)
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <h1 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight">
                    {organization.name}
                  </h1>
                  <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                </div>
                <p className="text-sm text-text-muted flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Verified QueueLess tenant &bull; virtual tickets active
                </p>
              </div>
            </div>

            <div className="flex items-center bg-indigo-50 border border-indigo-200 rounded-2xl self-start md:self-auto">
              <div className="text-center px-5 py-3 border-r border-indigo-200">
                <span className="text-[10px] uppercase font-bold text-indigo-600 block tracking-wider">Available counters</span>
                <span className="text-lg font-bold text-text-primary">{activeCounters.length}</span>
              </div>
              <div className="text-center px-5 py-3">
                <span className="text-[10px] uppercase font-bold text-indigo-600 block tracking-wider">People waiting</span>
                <span className="text-lg font-bold text-text-primary">{totalWaiting}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Counters Section */}
        <section>
          <div className="flex items-end justify-between gap-4 mb-6 flex-wrap">
            <div>
              <h2 className="text-xl font-bold text-text-primary flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-600" />
                Available Counters
              </h2>
              <p className="text-sm text-text-muted mt-1">
                Select a counter to view live queue details and book your token.
              </p>
            </div>
          </div>

          {counters.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-indigo-200 bg-white p-12 text-center">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center mx-auto mb-4">
                <Layers className="w-8 h-8 text-indigo-400" />
              </div>
              <h3 className="text-base font-bold text-text-primary">No counters available</h3>
              <p className="text-sm text-text-muted mt-1">
                This organization hasn't published any counters yet. Please check back later.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {counters.map((counter) => {
                const active = counter.status === 'ACTIVE';
                const waitingCount = counter.waitingCount || 0;
                const estimatedWait = counter.estimatedWaitMinutes || 0;
                const queueConfig = counter.queueConfiguration || {};
                const maxCapacity = queueConfig.maxQueueCapacity || 0;
                const remainingCapacity = maxCapacity > 0 ? Math.max(0, maxCapacity - waitingCount) : '∞';
                const isFull = maxCapacity > 0 && waitingCount >= maxCapacity;

                return (
                  <div
                    key={counter._id}
                    className={`group rounded-3xl p-6 shadow-sm transition-all duration-200 border ${
                      active
                        ? 'bg-white border-indigo-100 hover:shadow-md'
                        : 'bg-slate-50/80 border-slate-200 hover:shadow-sm'
                    }`}
                  >
                    {/* Counter header */}
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${
                              active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                active ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                            {active ? 'Available' : 'Closed for now'}
                          </span>
                        </div>
                        <h3 className={`text-lg font-bold transition-colors ${active ? 'text-text-primary group-hover:text-indigo-700' : 'text-slate-700'}`}>
                          {counter.name || 'Counter'}
                        </h3>
                        <p className={`text-[11px] font-semibold mt-0.5 ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                          {counter.category || 'Service Desk'}
                        </p>
                        {counter.description && (
                          <p className="text-xs text-text-muted mt-1 line-clamp-2">
                            {counter.description}
                          </p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border inline-flex items-center gap-1.5 ${
                          active && !isFull
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : active && isFull
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            active && !isFull ? 'bg-emerald-500' : active && isFull ? 'bg-rose-500' : 'bg-slate-400'
                          }`}
                        />
                        {isFull ? 'Full' : active ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    {!active && (
                      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
                        <p className="text-xs font-semibold text-amber-800">This counter is closed for now.</p>
                        <p className="text-[11px] text-amber-700/90 mt-0.5">Please check back later or choose another available counter.</p>
                      </div>
                    )}

                    {/* Live stats */}
                    <div className={`grid grid-cols-3 gap-3 mb-4 ${active ? '' : 'opacity-75'}`}>
                      <div className={`rounded-xl border px-3 py-2 ${active ? 'bg-indigo-50 border-indigo-100' : 'bg-slate-100 border-slate-200'}`}>
                        <div className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide mb-1 ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                          <Users className="w-3 h-3" />
                          Waiting
                        </div>
                        <p className="text-sm font-bold text-text-primary">
                          {waitingCount}
                          <span className="ml-1 text-[11px] font-medium text-text-muted">
                            {waitingCount === 1 ? 'person' : 'people'}
                          </span>
                        </p>
                      </div>

                      <div className={`rounded-xl border px-3 py-2 ${active ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-100 border-slate-200'}`}>
                        <div className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide mb-1 ${active ? 'text-emerald-600' : 'text-slate-500'}`}>
                          <Clock className="w-3 h-3" />
                          Est. wait
                        </div>
                        <p className="text-sm font-bold text-text-primary">~{estimatedWait} min</p>
                      </div>

                      <div className={`rounded-xl border px-3 py-2 ${active ? 'bg-indigo-50 border-indigo-100' : 'bg-slate-100 border-slate-200'}`}>
                        <div className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide mb-1 ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                          <Ticket className="w-3 h-3" />
                          Capacity
                        </div>
                        <p className="text-sm font-bold text-text-primary">
                          {maxCapacity > 0 ? `${waitingCount}/${maxCapacity}` : 'Unlimited'}
                        </p>
                      </div>
                    </div>

                    {/* Counter details (as configured by organization) */}
                    <div className={`mb-5 rounded-xl border px-3 py-3 ${active ? 'bg-slate-50 border-slate-100' : 'bg-slate-100/70 border-slate-200 opacity-80'}`}>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-text-muted mb-2">Counter details</p>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <div>
                          <span className="text-text-muted block">Avg. service duration</span>
                          <span className="font-semibold text-text-primary">~{queueConfig.estimatedServiceDuration ?? 15} min</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Min. waiting time</span>
                          <span className="font-semibold text-text-primary">{queueConfig.minWaitingTime ?? 0} min</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Max queue capacity</span>
                          <span className="font-semibold text-text-primary">{maxCapacity > 0 ? maxCapacity : 'Unlimited'}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Now serving</span>
                          <span className="font-semibold text-text-primary">{counter.currentServingToken || '?'}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Token prefix</span>
                          <span className="font-semibold text-text-primary">{queueConfig.tokenPrefix || 'Q'}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Walk-in</span>
                          <span className="font-semibold text-text-primary">{queueConfig.allowWalkIn === false ? 'No' : 'Yes'}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block">Online booking</span>
                          <span className="font-semibold text-text-primary">{queueConfig.allowOnlineBooking === false ? 'No' : 'Yes'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Book Token button */}
                    <button
                      onClick={() => active && !isFull && navigateToCounter(counter._id)}
                      disabled={!active || isFull}
                      className={`w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all duration-200 ${
                        active && !isFull
                          ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-soft shadow-indigo-200/50'
                          : 'bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {active && !isFull ? (
                        <>
                          <Ticket className="w-4 h-4" />
                          Book Token
                        </>
                      ) : isFull ? (
                        'Queue Full'
                      ) : (
                        'Closed for now'
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-indigo-100 py-6 text-center text-sm text-text-muted bg-white">
        QueueLess Platform &copy; 2026. All rights reserved.
      </footer>
    </div>
  );

  function navigateToCounter() {
    // Navigate to RapidJoinPage with organization context.
    // RapidJoinPage loads all counters for the org when no serviceId is provided.
    navigate(`/join/${slug}`, { replace: true });
  }
}

OrganizationDetailPage.displayName = 'OrganizationDetailPage';
