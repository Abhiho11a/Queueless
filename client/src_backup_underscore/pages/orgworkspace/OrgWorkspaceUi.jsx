import React from 'react';
import { Loader2, Inbox, AlertCircle, Building2 } from 'lucide-react';

/** Shared UI atoms for the Organization Owner/Manager workspace (light theme). */

export function StatusBadge({ status }) {
  const map = {
    ACTIVE: 'bg-status-success/10 text-status-success border-status-success/20',
    ONBOARDING: 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30',
    PENDING_OWNER_ACTIVATION: 'bg-warning/10 text-warning/80 border-warning/30',
    INACTIVE: 'bg-bg-card/50 text-text-muted border-border-default',
    SUSPENDED: 'bg-danger/10 text-danger/80 border-danger/30',
    ARCHIVED: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    PENDING: 'bg-warning/10 text-warning/80 border-warning/30',
    ACCEPTED: 'bg-status-success/10 text-status-success border-status-success/20',
    EXPIRED: 'bg-bg-card/50 text-text-muted border-border-default',
    REVOKED: 'bg-danger/10 text-danger/80 border-danger/30',
    ORGANIZATION_OWNER: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    ORGANIZATION_MANAGER: 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30',
    BRANCH_MANAGER: 'bg-teal-500/10 text-teal-600 border-teal-400/30',
    STAFF: 'bg-bg-card/50 text-text-muted border-border-default',
    ORG_WIDE: 'bg-indigo-500/10 text-indigo-600 border-indigo-400/30',
    SELECTED_BRANCHES: 'bg-warning/10 text-warning/80 border-warning/30',
  };
  const cls = map[status] || 'bg-bg-card/50 text-text-muted border-border-default';
  return (
    <span
      className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full border ${cls} uppercase tracking-wide`}
    >
      {status || '—'}
    </span>
  );
}

export function StatCard({ label, value, icon: Icon, tint, sub }) {
  return (
    <div className="bg-bg-card border border-border-default rounded-2xl p-5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${tint}`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-2xl font-extrabold text-text-primary">{value}</p>
      <p className="text-xs text-text-muted mt-0.5">{label}</p>
      {sub && <p className="text-[11px] text-text-muted mt-1">{sub}</p>}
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
        <AlertCircle className="w-7 h-7 text-rose-600" />
      </div>
      <h3 className="text-xl font-bold text-text-primary mb-3">Something went wrong</h3>
      <p className="text-text-secondary mb-6">{message || 'Please try again.'}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold shadow-lg shadow-brand-600/25 transition"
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
        <Building2 className="w-8 h-8 text-brand-600" />
      </div>
      <h3 className="text-xl font-bold text-text-primary mb-3">No records found</h3>
      <p className="text-text-secondary mb-6">{message}</p>
      <button
        className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition"
      >
        Add First Item
      </button>
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="w-5 h-5 animate-spin text-brand-600" />;
}