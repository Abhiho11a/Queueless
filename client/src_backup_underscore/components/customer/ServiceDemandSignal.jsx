import React, { useState } from 'react';
import { Users, Eye, Clock, Info } from 'lucide-react';

/**
 * ServiceDemandSignal Component
 *
 * Displays the live queue demand signal with strict semantic distinction:
 * 1. "waiting" = customers who actually joined the queue and have active WAITING status.
 * 2. "viewing now" = users currently viewing this service page.
 *
 * @param {Object} props
 * @param {string} props.serviceName
 * @param {string} props.departmentName
 * @param {number} props.waitingCount
 * @param {number} props.viewerCount
 * @param {number} props.estWaitMinutes
 * @param {string} props.presenceStatus - 'LOADING' | 'LIVE' | 'DISCONNECTED' | 'ERROR'
 * @param {Object} props.demandSignal - { level, label, description, badgeClass, dotClass }
 * @param {string} props.className - optional styling container overrides
 */
export default function ServiceDemandSignal({
  serviceName,
  departmentName,
  prefix,
  waitingCount = 0,
  viewerCount = 0,
  estWaitMinutes = 0,
  presenceStatus = 'LIVE',
  demandSignal,
  className = '',
}) {
  const [showTooltip, setShowTooltip] = useState(false);

  const isLive = presenceStatus === 'LIVE';
  const isLoading = presenceStatus === 'LOADING';

  return (
    <div
      className={`bg-bg-card/80 border-border-default rounded-3xl p-5 sm:p-6 backdrop-blur-xl relative overflow-hidden transition-all duration-300 shadow-xl ${className}`}
    >
      {/* Subtle decorative background gradient */}
      <div className="absolute top-0 right-0 w-48 h-48 bg-gradient-to-bl from-brand-600/10 via-indigo-600/5 to-transparent rounded-full blur-2xl pointer-events-none" />

      {/* Header: Service & Department */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 relative">
        <div>
          {prefix && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-brand-500/10 border border-brand-500/20 text-brand-600 font-mono text-[11px] font-black uppercase mb-1.5">
              <span>{prefix}</span>
              <span className="text-text-secondary">â€¢</span>
              <span className="text-[10px] text-slate-500 font-sans font-semibold">Service Desk</span>
            </div>
          )}
          <h2 className="text-lg sm:text-xl font-black text-text-primary font-black tracking-tight leading-snug">
            {serviceName || 'Service Desk'}
          </h2>
          {departmentName && (
            <p className="text-xs font-medium text-text-secondary mt-0.5">{departmentName}</p>
          )}
        </div>

        {/* Live Demand Activity Badge */}
        {demandSignal && isLive && (
          <div className="self-start sm:self-center">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${demandSignal.badgeClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${demandSignal.dotClass}`} />
              <span>{demandSignal.label}</span>
            </div>
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-border-border-default to-transparent my-4" />

      {/* Main Signal Display */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Waiting + Viewing Counters (Combined in one clear semantic sentence) */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-sm">
          {/* Waiting Count */}
          <div className="inline-flex items-center gap-1.5 font-bold text-text-primary bg-bg-card/80 px-3 py-1.5 rounded-xl border border-border-default">
            <Users className="w-4 h-4 text-brand-600 flex-shrink-0" />
            <span className="text-base text-brand-600 font-black tracking-tight">{waitingCount}</span>
            <span className="text-xs text-text-secondary font-semibold">
              {waitingCount === 1 ? 'person waiting' : 'people waiting'}
            </span>
          </div>

          <span className="text-text-secondary font-bold hidden sm:inline">&bull;</span>

          {/* Viewing Count */}
          <div className="inline-flex items-center gap-1.5 font-bold text-text-secondary bg-bg-card/80 px-3 py-1.5 rounded-xl border border-border-default relative">
            {isLive ? (
              <>
                <span className="relative flex h-2 w-2 mr-0.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <Eye className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span className="text-base text-emerald-600 font-black tracking-tight transition-all duration-300">
                  {viewerCount}
                </span>
                <span className="text-xs text-text-secondary font-semibold">viewing now</span>
              </>
            ) : isLoading ? (
              <>
                <span className="w-2 h-2 rounded-full bg-brand-400 animate-pulse" />
                <span className="text-xs text-slate-500">Loading live activity...</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-slate-500" />
                <span className="text-xs text-slate-500">Live activity unavailable</span>
              </>
            )}

            {/* Informational Tooltip Button */}
            <button
              type="button"
              onClick={() => setShowTooltip((prev) => !prev)}
              onMouseEnter={() => setShowTooltip(true)}
              onMouseLeave={() => setShowTooltip(false)}
              className="ml-1 p-0.5 rounded text-text-secondary hover:text-text-muted transition-colors"
              aria-label="What does viewing now mean?"
            >
              <Info className="w-3.5 h-3.5" />
            </button>

            {/* Tooltip Popup */}
            {showTooltip && (
              <div className="absolute bottom-full left-0 mb-2 w-64 p-3 bg-bg-card border border-border-default rounded-2xl shadow-2xl z-50 text-[11px] text-slate-600 leading-relaxed backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150">
                <div className="font-bold text-text-primary mb-1 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  Live Viewer Demand
                </div>
                Viewing count shows users currently viewing this service page. They have not necessarily joined the queue.
                <div className="mt-1.5 pt-1.5 border-t border-border-default text-[10px] text-slate-500">
                  <Users className="w-3 h-3 inline mr-1 text-brand-600" />
                  Only customers who generated a ticket are counted as waiting.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Estimated Wait Time */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-bg-card/40 border-border-default text-xs font-semibold text-text-secondary self-start sm:self-auto">
          <Clock className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>Estimated wait</span>
          <span className="text-text-primary font-black text-sm">
            {waitingCount === 0 ? '~0 min' : `~${estWaitMinutes} min`}
          </span>
        </div>
      </div>

      {/* Explanatory footer disclaimer */}
      <p className="text-[11px] text-text-secondary mt-3 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-brand-600/20" />
        <span>
          Viewing count shows users currently viewing this service page. They have not necessarily joined the queue.
        </span>
      </p>
    </div>
  );
}
















