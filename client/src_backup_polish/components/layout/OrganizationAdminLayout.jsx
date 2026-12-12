import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import OrganizationSidebar from './OrganizationSidebar';
import OrganizationTopbar from './OrganizationTopbar';

/**
 * OrganizationAdminLayout — reusable shell for all Organization Admin routes.
 *
 * Provides a persistent left sidebar, a clean top header, and a dynamic main
 * content area rendered via React Router's Outlet. Sidebar collapse preference
 * is persisted in localStorage and survives navigation.
 */
export default function OrganizationAdminLayout({ org, role, children, onLogout }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('queueless_sidebar_collapsed') === 'true'; } catch { return false; } });

  const handleMenuToggle = () => setMobileMenuOpen((open) => !open);
  const handleSidebarToggle = () => { window.dispatchEvent(new Event('queueless-sidebar-toggle')); setCollapsed(value => !value); };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary">
      {/* Desktop sidebar (always rendered; hidden on mobile via topbar toggle) */}
      <OrganizationSidebar org={org} role={role} onLogout={onLogout} mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />

      {/* Top header */}
      <div className={`transition-[margin] duration-200 ${collapsed ? 'md:ml-[76px]' : 'md:ml-64'}`}>
        <OrganizationTopbar org={org} role={role} onMenuToggle={handleMenuToggle} onSidebarToggle={handleSidebarToggle} />
      </div>

      {/* Main content area */}
      <main
        className={`min-h-screen min-w-0 bg-bg-primary transition-[margin] duration-200 ${collapsed ? 'md:ml-[76px]' : 'md:ml-64'}`}
      >
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          {children || <Outlet />}
        </div>
      </main>

      {/* Mobile drawer backdrop (rendered by sidebar when open) */}
    </div>
  );
}