import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';

/**
 * Breadcrumbs — derives the current breadcrumb trail from the route path.
 * Falls back to the existing common/Breadcrumb when explicit items are passed.
 */
const ROUTE_LABELS = {
  '/admin/dashboard': 'Overview',
  '/admin/services': 'Services',
  '/admin/counters': 'Counters',
  '/admin/staff': 'Team Members',
  '/admin/qr': 'QR Desk',
  '/admin/settings': 'Organization Settings',
  '/admin/organization': 'Organization Profile',
};

export default function Breadcrumbs({ items }) {
  const location = useLocation();

  // If explicit items are provided, render them directly.
  if (items && items.length > 0) {
    return (
      <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1 text-[11px] font-medium text-text-secondary">
        <Link
          to="/directory"
          className="flex items-center gap-1 text-text-secondary hover:text-brand-600 transition group"
        >
          <Home className="w-3 h-3 group-hover:text-brand-600 transition" />
          <span>Home</span>
        </Link>
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <React.Fragment key={`${item.label}-${i}`}>
              <ChevronRight className="w-3 h-3 text-text-muted flex-shrink-0" />
              {isLast || !item.to ? (
                <span className="text-text-primary font-semibold truncate max-w-[180px]">
                  {item.label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  className="text-text-secondary hover:text-brand-600 transition truncate max-w-[180px]"
                >
                  {item.label}
                </Link>
              )}
            </React.Fragment>
          );
        })}
      </nav>
    );
  }

  // Derive from current route.
  const segments = location.pathname.split('/').filter(Boolean);
  const crumbs = [];
  let path = '';
  for (const seg of segments) {
    path += `/${seg}`;
    const label = ROUTE_LABELS[path] || seg;
    crumbs.push({ label, to: path });
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1 text-[11px] font-medium text-slate-600">
      <Link
        to="/directory"
        className="flex items-center gap-1 text-slate-600 hover:text-brand-600 transition group"
      >
        <Home className="w-3 h-3 group-hover:text-brand-600 transition" />
        <span>Home</span>
      </Link>
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <React.Fragment key={crumb.to}>
            <ChevronRight className="w-3 h-3 text-slate-600 flex-shrink-0" />
            {isLast ? (
              <span className="text-slate-100 font-semibold truncate max-w-[180px]">
                {crumb.label}
              </span>
            ) : (
              <Link
                to={crumb.to}
                className="text-slate-600 hover:text-brand-600 transition truncate max-w-[180px]"
              >
                {crumb.label}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
