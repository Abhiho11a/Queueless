import React from 'react';
import { Link } from 'react-router-dom';
import { Home, ChevronRight } from 'lucide-react';

/**
 * Breadcrumb — shows the current location in the navigation hierarchy.
 * items: array of { label, to? } — the last item is the current page (not a link).
 * The leading "Home" always links back to the directory.
 */
export default function Breadcrumb({ items = [], homeTo = '/directory', homeLabel = 'Home' }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center flex-wrap gap-1 text-[11px] font-medium text-text-secondary"
    >
      <Link
        to={homeTo}
        className="flex items-center gap-1 text-text-secondary hover:text-brand-600 transition group"
      >
        <Home className="w-3 h-3 group-hover:text-brand-600 transition" />
        <span>{homeLabel}</span>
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
