import React from 'react';
import { Loader2, Inbox } from 'lucide-react';

/** Small reusable UI atoms for the Super Admin workspace. */

export function StatusBadge({ status }) {
  const map = {
    ACTIVE: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    ONBOARDING: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
    PENDING_OWNER_ACTIVATION: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    INACTIVE: 'bg-bg-card/50 text-text-secondary border-border-default',
    SUSPENDED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    ARCHIVED: 'bg-indigo-500/10 text-indigo-400 border-indigo-400/30',
    PENDING: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    ACCEPTED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    EXPIRED: 'bg-bg-card/50 text-text-secondary border-border-default',
    REVOKED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    SUPER_ADMIN: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
    USER: 'bg-bg-card/50 text-text-secondary border-border-default',
  };
  const cls = map[status] || 'bg-bg-card/50 text-text-secondary border-border-default';
  return (
    <span className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cls} uppercase tracking-wide`}>
      {status || '—'}
    </span>
  );
}

export function StatCard({ label, value, icon: Icon, tint }) {
  return (
    <div className="bg-bg-card border border-border-default rounded-2xl p-5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${tint}`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-2xl font-extrabold text-text-primary">{value}</p>
      <p className="text-xs text-text-secondary mt-0.5">{label}</p>
    </div>
  );
}

export function LoadingState({ rows = 4 }) {
  return (
    <div className="space-y-3 py-8">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 rounded-2xl p-6 shadow-sm animate-pulse"
        />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="bg-bg-card/50 border border-border-default rounded-3xl p-8 sm:p-12 text-center backdrop-blur">
      <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto mb-6">
        <AlertCircle className="w-7 h-7 text-rose-400" />
      </div>
      <h3 className="text-xl font-bold text-text-primary mb-3">Something went wrong</h3>
      <p className="text-text-secondary mb-6">{message || 'Please try again.'}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-text-primary font-semibold shadow-lg shadow-brand-600/25 transition"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message = 'No records found.' }) {
  return (
    <div className="bg-bg-card/50 border border-border-default rounded-3xl p-12 sm:p-16 text-center backdrop-blur">
      <div className="w-16 h-16 rounded-3xl bg-brand-100 flex items-center justify-center mx-auto mb-6">
        <Inbox className="w-8 h-8 text-brand-400" />
      </div>
      <h3 className="text-xl font-bold text-text-primary mb-3">No records found</h3>
      <p className="text-text-secondary mb-6">{message}</p>
      <button
        className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-text-primary text-xs font-semibold transition"
      >
        Add First
      </button>
    </div>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination) return null;
  const { page, totalPages } = pagination;
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-border-default text-xs">
      <span className="text-text-secondary">
        Page {page} of {totalPages}
      </span>
      <div className="flex items-center gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="px-3 py-1.5 rounded-lg bg-bg-card hover:bg-bg-secondary text-text-primary border border-border-default hover:border-border-soft disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          Prev
        </button>
        <button
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="px-3 py-1.5 rounded-lg bg-bg-card hover:bg-bg-secondary text-text-primary border border-border-default disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="w-5 h-5 animate-spin text-brand-400" />;
}