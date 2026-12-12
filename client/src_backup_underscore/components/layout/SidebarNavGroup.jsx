import React from 'react';
import SidebarNavItem from './SidebarNavItem';

/**
 * SidebarNavGroup — a labeled group of navigation items with a visual divider.
 */
export default function SidebarNavGroup({ title, items, collapsed, onNavigate }) {
  return (
    <section className="space-y-1">
      {!collapsed && <h2 className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-text-muted">{title}</h2>}
      {items.map((item) => (
          <SidebarNavItem key={item.path} item={item} collapsed={collapsed} onNavigate={onNavigate} />
      ))}
    </section>
  );
}