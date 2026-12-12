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
 * CounterCards - Customer Counter Selection UI (compact vertical layout)
 * Renders small rectangular counter cards stacked vertically with compact height
 * and wider width. Cards are arranged one by one (vertically), and the container
 * is vertically scrollable so all cards are visible.
 *
 * @param {Object[]} counters - Array of counter objects from backend
 * @param {string} counters[]._id - Counter ObjectId
 * @param {string} counters[].name - Counter name (simplified architecture)
 * @param {string} counters[].category - Counter category
 * @param {string} counters[].description - Counter description (optional)
 * @param {string} counters[].counterNumber - Legacy counter name/number
 * @param {string} counters[].status - 'ACTIVE' | 'INACTIVE' (legacy: 'PAUSED' | 'OFFLINE')
 * @param {number} counters[].waitingCount - People waiting for this counter
 * @param {number} counters[].estimatedWaitMinutes - Estimated wait minutes
 * @param {string|null} counters[].currentServingToken - Currently serving token
 * @param {boolean} counters[].isRecommended - Shortest-wait eligible counter
 * @param {string} selectedCounterId - Currently selected counter id
 * @param {function} onSelectCounter - Callback when a counter is selected
 */
export default function CounterCards({
  counters = [],
  selectedCounterId = null,
  onSelectCounter,
}) {
  const eligibleCounters = counters.filter(
    (c) => c.status === 'ACTIVE'
  );

  const recommendedId = useMemo(() => {
    if (eligibleCounters.length === 0) return null;
    return eligibleCounters.reduce(
      (best, c) =>
        c.estimatedWaitMinutes < best.estimatedWaitMinutes ? c : best,
      eligibleCounters[0]
    )._id;
  }, [eligibleCounters]);

  const isSelected = (id) => String(id) === String(selectedCounterId);
  const isRecommended = (id) => String(id) === String(recommendedId);

  if (counters.length === 0) {
    return (
      <div className="bg-bg-card border-border-default/80 rounded-2xl p-4 shadow-shadow-lg backdrop-blur">
        <div className="flex flex-col items-center justify-center py-6 text-center">
          <AlertCircle className="w-6 h-6 text-text-muted mb-2" />
          <p className="text-xs text-text-muted">
            No counters available for this service right now.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bg-card rounded-2xl p-4 shadow-shadow-lg backdrop-blur overflow-y-auto max-h-[90vh]">
      <div className="space-y-2">
        {counters.map((counter) => {
          const active = counter.status === 'ACTIVE';
          const selected = isSelected(counter._id);
          const recommended = isRecommended(counter._id) && active;
          const disabled = !active;

          return (
            <div
              key={counter._id}
              className={`min-w-[280px] rounded-2xl p-3 bg-bg-card border-border-default/50 transition-all duration-200 ${selected
                ? 'ring-2 ring-brand-500 ring-offset-2'
                : disabled
                  ? 'opacity-70 grayscale'
                  : 'hover:border-border-soft hover:bg-bg-secondary/80'}`}
            >
              <div className={`p-3 rounded-2xl transition-colors duration-200 ${selected
                ? 'bg-bg-secondary border-brand-500/50 shadow-brand-500/20'
                : disabled
                  ? 'opacity-70 grayscale'
                  : 'bg-bg-secondary/60 border-border-soft/60 hover:border-border-soft hover:bg-bg-secondary/80'}`}>
                {/* Recommended badge */}
                {recommended && (
                  <div className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase tracking-tighter">
                    <Zap className="w-2 h-2" />
                    Recommended
                  </div>
                )}

                {/* Status badge */}
                <div className="mb-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-tighter">
                  <span
                    className={`w-1 h-1 rounded-full ${active ? 'bg-emerald-500 animate-pulse' : counter.status === 'PAUSED' ? 'bg-amber-500' : 'bg-bg-card/50'}`}
                  />
                  <span className={active ? 'text-emerald-300' : counter.status === 'PAUSED' ? 'text-amber-600' : 'text-text-secondary'}>
                    {active ? 'Available' : counter.status === 'PAUSED' ? 'Paused' : 'Unavailable'}
                  </span>
                </div>

                {/* Counter name/category/description */}
                <div className="mb-1">
                  <h4 className={`font-bold text-text-primary tracking-tight ${selected ? 'text-brand-400' : 'text-text-secondary'}`} style={{ fontSize: '11px' }}>
                    {counter.name || counter.counterNumber || 'Counter'}
                  </h4>
                  <p className="text-[8px] text-text-secondary font-semibold uppercase tracking-wider">
                    {counter.category || 'Service Desk'}
                  </p>
                  {counter.description && (
                    <p className="text-[8px] text-text-muted mt-0.5 line-clamp-2">{counter.description}</p>
                  )}
                </div>

                {/* Waiting count */}
                <div className="mb-1 flex items-center gap-1">
                  <Users className="w-2 h-2 text-brand-400 flex-shrink-0" />
                  <span className={`text-base font-black ${selected ? 'text-brand-400' : 'text-text-primary'}`} style={{ fontSize: '10px' }}>
                    {counter.waitingCount ?? 0}
                  </span>
                  <span className="text-[7px] text-text-secondary font-semibold">
                    {counter.waitingCount === 1 ? 'person waiting' : 'people waiting'}
                  </span>
                </div>

                {/* Estimated wait time */}
                <div className="mb-1 flex items-center gap-1">
                  <Clock className="w-2 h-2 text-emerald-400 flex-shrink-0" style={{ fontSize: '10px' }} />
                  <span className={`text-base font-black ${selected ? 'text-brand-400' : 'text-text-primary'}`} style={{ fontSize: '10px' }}>
                    ~{counter.estimatedWaitMinutes ?? 0}m
                  </span>
                  <span className="text-[7px] text-text-secondary font-semibold">
                    est. wait
                  </span>
                </div>

                {/* Currently serving token */}
                {counter.currentServingToken && (
                  <div className="mb-1 p-1.5 rounded-xl bg-bg-card/70 border-border-default/50 text-center">
                    <span className="text-[7px] text-text-primary font-semibold uppercase tracking-wider block mb-0.5">
                      Now Serving
                    </span>
                    <span className="text-[8px] font-mono text-brand-400 font-bold">
                      #{counter.currentServingToken}
                    </span>
                  </div>
                )}

                {/* Select Counter action */}
                <button
                  type="button"
                  onClick={() => !disabled && onSelectCounter(counter._id)}
                  disabled={disabled}
                  className={`w-full py-1.5 rounded-xl text-[8px] font-bold transition-all duration-200 flex items-center justify-center gap-1 ${disabled
                    ? 'bg-bg-card/50 border-border-default cursor-not-allowed'
                    : selected
                      ? 'bg-brand-500 border-border-default/30 text-text-primary hover:bg-brand-600 shadow-brand-500/20 hover:shadow-brand-500/30'
                      : 'bg-bg-secondary border-border-default hover:border-border-soft hover:bg-bg-secondary/80'}`}
                >
                  {selected ? (
                    <>
                      <ShieldCheck className="w-2.5 h-2.5" />
                      Selected
                    </>
                  ) : (
                    <>
                      <ArrowRight className="w-2.5 h-2.5" />
                      Select Counter
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}

        {/* Empty state when no counters match */}
        {eligibleCounters.length === 0 && (
          <div
            className="min-w-[280px] p-3 rounded-2xl border-border-default/50 text-center text-text-muted"
          >
            <AlertCircle className="w-4 h-4 text-text-muted mx-auto mb-1" />
            <p className="text-xs">No active counters available</p>
          </div>
        )}
      </div>
    </div>
  );
}

CounterCards.displayName = 'CounterCards';
