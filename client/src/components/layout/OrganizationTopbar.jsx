import React from 'react';
import { Menu, PanelLeftClose } from 'lucide-react';
import Breadcrumbs from './Breadcrumbs';
import OrganizationProfileMenu from './OrganizationProfileMenu';
import { useLocation } from 'react-router-dom';

/**
 * OrganizationTopbar — clean top header for the Organization Admin dashboard (light theme).
 *
 * Left: sidebar toggle (mobile hamburger) + breadcrumbs.
 * Right: notifications (existing functionality), organization identity,
 * user avatar/initials, admin name, profile dropdown with logout.
 */
export default function OrganizationTopbar({ onMenuToggle, onSidebarToggle, org, role }) {
  const location = useLocation();
  const workspace = location.pathname.startsWith('/workspace');
  const root = workspace ? '/workspace' : '/admin/dashboard';
  const pageLabels = {
    '/workspace': 'Overview',
    '/workspace/operations': 'Live Operations',
    '/workspace/manage': 'Organization Management',
    '/workspace/team': 'Team Members',
    '/workspace/reports': 'Reports & Analytics',
    '/admin/dashboard': 'Overview',
    '/admin/services': 'Services',
    '/admin/counters': 'Counters',
    '/admin/staff': 'Team Members',
    '/admin/qr': 'QR Desk',
    '/admin/settings': 'Organization Settings',
    '/admin/organization': 'Organization Profile',
  };
  const breadcrumbItems = [
    { label: 'QueueLess', to: root },
    { label: org?.name || 'Organization', to: root },
    { label: pageLabels[location.pathname] || 'Workspace' },
  ];

  return (
    <header className="sticky top-0 z-20 flex flex-col md:flex-row md:items-center md:justify-between gap-2 px-4 py-3 border-b border-border-default/80 bg-bg-card/80 backdrop-blur">
      <div className="flex items-center gap-3">
        <button onClick={onSidebarToggle} className="hidden rounded-lg p-2 text-text-muted hover:bg-bg-secondary hover:text-accent-primary md:block" aria-label="Collapse or expand sidebar" title="Collapse or expand sidebar"><PanelLeftClose className="h-4 w-4" /></button>
        <button
          onClick={onMenuToggle}
          className="md:hidden p-2 rounded-lg bg-bg-card/80 text-text-muted border border-border-default/60 hover:bg-bg-card/10 hover:text-accent-primary transition"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Breadcrumbs items={breadcrumbItems} />
      </div>

      <div className="flex items-center gap-4">
        <OrganizationProfileMenu org={org} role={role} />
      </div>
    </header>
  );
}