import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import SidebarNavGroup from './SidebarNavGroup';
import { LayoutDashboard, Activity, Settings2, Users, BarChart3, LogOut, X, PanelLeftClose, PanelLeftOpen, Building2 } from 'lucide-react';

export default function OrganizationSidebar({ org, role, onLogout, mobileOpen = false, onMobileClose = () => {} }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('queueless_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  useEffect(() => { try { localStorage.setItem('queueless_sidebar_collapsed', String(collapsed)); } catch {} }, [collapsed]);
  useEffect(() => {
    const toggle = () => setCollapsed(value => !value);
    window.addEventListener('queueless-sidebar-toggle', toggle);
    return () => window.removeEventListener('queueless-sidebar-toggle', toggle);
  }, []);

  const isWorkspace = window.location.pathname.startsWith('/workspace');
  const root = isWorkspace ? '/workspace' : '/admin';
  const groups = [
    { title: 'Workspace', items: [
      { label: 'Overview', path: isWorkspace ? '/workspace' : '/admin/dashboard', icon: LayoutDashboard, end: true },
      ...(isWorkspace ? [{ label: 'Queue Operations', path: '/workspace/operations', icon: Activity }] : [{ label: 'QR Desk', path: '/admin/qr', icon: Activity }]),
    ] },
    { title: 'Organization management', items: isWorkspace
      ? [{ label: 'Counters', path: '/workspace/manage', icon: Building2 }, { label: 'Staff', path: '/workspace/team', icon: Users }]
      : [{ label: 'Counters', path: '/admin/counters', icon: Building2 }, { label: 'Staff', path: '/admin/staff', icon: Users }] },
    ...(isWorkspace ? [{ title: 'Insights', items: [{ label: 'Reports', path: '/workspace/reports', icon: BarChart3 }] }] : []),
    { title: 'Settings', items: [{ label: 'Settings', path: isWorkspace ? '/workspace/manage' : '/admin/settings', icon: Settings2 }] },
  ];
  const signOut = () => {
    onMobileClose();
    if (onLogout) { onLogout(); return; }
    if (isWorkspace) {
      localStorage.removeItem('queueless_workspace');
      localStorage.removeItem('queueless_workspace_membership_id');
    }
    logout();
    navigate('/login');
  };
  const content = (isMobile = false) => <>
    <div className="flex items-center gap-3 px-4 py-5 border-b border-border-default/80">
      <Link to={root === '/workspace' ? '/workspace' : '/admin/dashboard'} onClick={onMobileClose} className="flex min-w-0 flex-1 items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-lg font-black text-white shadow-sm shadow-indigo-500/20">Q</span>
        {(!collapsed || isMobile) && <span className="min-w-0"><strong className="block text-text-primary">QueueLess</strong><small className="block max-w-40 truncate text-text-muted">{org?.name || user?.organizationName || 'Organization workspace'}</small></span>}
      </Link>
      {isMobile ? <button onClick={onMobileClose} aria-label="Close navigation" className="rounded-lg p-2 text-text-muted hover:bg-bg-secondary"><X size={18}/></button> : <button onClick={() => window.dispatchEvent(new Event('queueless-sidebar-toggle'))} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="rounded-lg p-2 text-text-muted hover:bg-bg-secondary hover:text-text-primary">{collapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}</button>}
    </div>
    <div className="border-b border-border-default/80 px-4 py-3"><div className="flex items-center gap-2 text-xs font-medium text-text-muted"><Building2 size={14} className="text-accent-primary"/><span className="truncate">{org?.name || 'Organization'}</span></div>{(!collapsed || isMobile) && <div className="mt-1 pl-[22px] text-[10px] uppercase tracking-wider text-text-muted">{role?.replaceAll('_',' ') || 'Admin workspace'}</div>}</div>
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">{groups.map(group => <SidebarNavGroup key={group.title} title={group.title} items={group.items} collapsed={!isMobile && collapsed} onNavigate={onMobileClose}/>)}</nav>
    <div className="border-t border-border-default/80 p-3"><div className="mb-2 flex min-w-0 items-center gap-2 px-1"><div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-primary text-[11px] font-bold text-white">{user?.name?.split(' ').map(n => n[0]).join('').slice(0,2).toUpperCase() || 'U'}</div>{(!collapsed || isMobile) && <div className="min-w-0 flex-1"><p className="truncate text-text-primary font-semibold">{user?.name}</p><p className="truncate text-[10px] text-text-muted">{user?.email}</p></div>}</div><button onClick={signOut} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-text-muted transition hover:bg-rose-50 hover:text-rose-700 ${collapsed && !isMobile ? 'justify-center' : ''}`} title="Sign out"><LogOut size={16}/>{(!collapsed || isMobile) && 'Sign out'}</button></div>
  </>;
  return <>
    <aside className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border-default/80 bg-bg-card transition-[width] duration-200 md:flex ${collapsed ? 'w-[76px]' : 'w-64'}`}>{content()}</aside>
    {mobileOpen && <div className="fixed inset-0 z-40 bg-bg-secondary/60 md:hidden" onClick={onMobileClose} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-[min(18rem,86vw)] flex-col border-r border-border-default bg-bg-card transition-transform duration-200 md:hidden ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>{content(true)}</aside>
  </>;
}


