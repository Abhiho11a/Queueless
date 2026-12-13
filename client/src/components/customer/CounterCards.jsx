import React, { useMemo } from 'react';
import {
  Users,
  Clock,
  AlertCircle,
  Zap,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

/**
 * CounterCards - customer counter selection.
 * Shows live waiting/ETA per counter with a clear selected state.
 */
export default function CounterCards({
  counters = [],
  selectedCounterId = null,
  onSelectCounter,
}) {
  const eligibleCounters = counters.filter((c) => c.status === 'ACTIVE');

  const recommendedId = useMemo(() => {
    if (eligibleCounters.length === 0) return null;
    return eligibleCounters.reduce(
      (best, c) => (c.estimatedWaitMinutes < best.estimatedWaitMinutes ? c : best),
      eligibleCounters[0]
    )._id;
  }, [eligibleCounters]);

  const isSelected = (id) => String(id) === String(selectedCounterId);
  const isRecommended = (id) => String(id) === String(recommendedId);

  if (counters.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border-default bg-bg-secondary/40 p-8 text-center">
        <AlertCircle className="w-7 h-7 text-text-muted mx-auto mb-2" />
        <p className="text-sm font-medium text-text-secondary">No counters available for this service right now.</p>
        <p className="text-xs text-text-muted mt-1">Please check back in a moment or choose another service.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
      {counters.map((counter) => {
        const active = counter.status === 'ACTIVE';
        const selected = isSelected(counter._id);
        const recommended = isRecommended(counter._id) && active;
        const disabled = !active;

        return (
          <button
            key={counter._id}
            type="button"
            onClick={() => !disabled && onSelectCounter(counter._id)}
            disabled={disabled}
            className={`w-full text-left rounded-2xl border p-4 transition-all duration-200 ${
              selected
                ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200 shadow-soft'
                : disabled
                  ? 'border-border-default bg-bg-secondary/50 opacity-70 cursor-not-allowed'
                  : 'border-border-default bg-bg-card hover:border-brand-300 hover:bg-bg-secondary/60 hover:shadow-soft'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  {recommended && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase tracking-wide">
                      <Zap className="w-3 h-3" />
                      Recommended
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${
                      active
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : counter.status === 'PAUSED'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        active ? 'bg-emerald-500' : counter.status === 'PAUSED' ? 'bg-amber-500' : 'bg-slate-400'
                      }`}
                    />
                    {active ? 'Available' : counter.status === 'PAUSED' ? 'Paused' : 'Closed for now'}
                  </span>
                </div>

                <h4 className={`text-sm font-bold ${selected ? 'text-brand-700' : 'text-text-primary'}`}>
                  {counter.name || counter.counterNumber || 'Counter'}
                </h4>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {counter.category || 'Service Desk'}
                  {counter.description ? ` · ${counter.description}` : ''}
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold flex-shrink-0 ${
                  selected
                    ? 'bg-brand-600 text-white'
                    : disabled
                      ? 'bg-bg-card text-text-muted border border-border-default'
                      : 'bg-bg-secondary text-text-secondary border border-border-default'
                }`}
              >
                {selected ? <ShieldCheck className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                {selected ? 'Selected' : 'Select'}
              </span>
            </div>

            {!active && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-amber-800">
                  {counter.status === 'PAUSED' ? 'This counter is paused for now.' : 'This counter is closed for now.'}
                </p>
                <p className="text-[10px] text-amber-700/90 mt-0.5">You can view its details, but booking is unavailable right now.</p>
              </div>
            )}

            <div className={`mt-4 grid grid-cols-3 gap-3 ${active ? '' : 'opacity-75'}`}>
              <div className="rounded-xl bg-white/70 border border-border-default/70 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-1">
                  <Users className="w-3 h-3 text-brand-600" />
                  Waiting
                </div>
                <p className="text-sm font-bold text-text-primary">
                  {counter.waitingCount ?? 0}
                  <span className="ml-1 text-[11px] font-medium text-text-muted">
                    {(counter.waitingCount ?? 0) === 1 ? 'person' : 'people'}
                  </span>
                </p>
              </div>

              <div className="rounded-xl bg-white/70 border border-border-default/70 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-1">
                  <Clock className="w-3 h-3 text-emerald-700" />
                  Est. wait
                </div>
                <p className="text-sm font-bold text-text-primary">~{counter.estimatedWaitMinutes ?? 0} min</p>
              </div>

              <div className="rounded-xl bg-white/70 border border-border-default/70 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-1">
                  <ShieldCheck className="w-3 h-3 text-accent-primary" />
                  Now serving
                </div>
                <p className="text-sm font-bold text-text-primary font-mono">
                  {counter.currentServingToken ? `#${counter.currentServingToken}` : '—'}
                </p>
              </div>
            </div>

            {/* Counter details (configured by organization) */}
            {counter.queueConfiguration && (
              <div className="mt-3 rounded-xl bg-white/70 border border-border-default/70 px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted mb-2">Counter details</p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Min wait</span><span className="font-semibold text-text-primary">{counter.queueConfiguration.minWaitingTime ?? 0} min</span></div>
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Max capacity</span><span className="font-semibold text-text-primary">{counter.queueConfiguration.maxQueueCapacity > 0 ? counter.queueConfiguration.maxQueueCapacity : 'Unlimited'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Avg. duration</span><span className="font-semibold text-text-primary">~{counter.queueConfiguration.estimatedServiceDuration ?? 15} min</span></div>
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Token prefix</span><span className="font-semibold text-text-primary">{counter.queueConfiguration.tokenPrefix || 'Q'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Walk-in</span><span className="font-semibold text-text-primary">{counter.queueConfiguration.allowWalkIn === false ? 'No' : 'Yes'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-text-muted">Online booking</span><span className="font-semibold text-text-primary">{counter.queueConfiguration.allowOnlineBooking === false ? 'No' : 'Yes'}</span></div>
                </div>
              </div>
            )}
          </button>
        );
      })}

      {eligibleCounters.length === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="text-xs font-medium text-amber-800">All counters are closed for now. Please check back later.</p>
        </div>
      )}
    </div>
  );
}

CounterCards.displayName = 'CounterCards';

