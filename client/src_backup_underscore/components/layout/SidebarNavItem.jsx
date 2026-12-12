import React from 'react';
import { NavLink } from 'react-router-dom';
import { useLocation } from 'react-router-dom';

/**
 * SidebarNavItem — a single navigation link in the organization admin sidebar.
 *
 * - Highlights when its route is active (exact match for the dashboard root,
 *   prefix match otherwise).
 * - Shows icon + label when expanded, icon-only with tooltip when collapsed.
 * - Hover and active states use the brand accent.
 */
export default function SidebarNavItem({ item, collapsed, onNavigate }) {
  const location = useLocation();
  const Icon = item.icon;

  const isCurrentlyActive = item.end
    ? location.pathname === item.path
    : location.pathname.startsWith(item.path) && item.path !== '/';

  return (
    <NavLink
      to={item.path}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive: navActive }) => {
        const active = navActive || isCurrentlyActive;
        const base = 'flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-200';
        if (collapsed) {
          return `${base} ${
            active
              ? 'bg-accent-primary/20 text-accent-primary/80 border-r-2 border-accent-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/50'
          }`;
        }
        return `${base} ${
          active
            ? 'bg-accent-primary/20 text-accent-primary/80 border border-accent-primary/30 shadow-sm shadow-accent-primary/10'
            : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/50'
        }`;
      }}
      title={collapsed ? item.label : undefined}
    >
      {({ isActive: navActive }) => {
        const active = navActive || isCurrentlyActive;
        return (
          <>
            <div className="flex items-center justify-center w-8 flex-shrink-0">
              <Icon className={`w-5 h-5 ${active ? 'text-accent-primary' : 'text-text-muted'}`} />
            </div>
            {!collapsed && <span className="truncate">{item.label}</span>}
          </>
        );
      }}
    </NavLink>
  );
}