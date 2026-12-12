import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { organizationApi } from '../../api/organization.api';
import { useAuth } from '../../context/AuthContext';
import Breadcrumb from '../../components/common/Breadcrumb';
import {
  Building2,
  Search,
  ChevronRight,
  Sparkles,
  Stethoscope,
  GraduationCap,
  Landmark,
  Briefcase,
  Store,
  Wrench,
  Zap,
  Layers,
  ShieldCheck,
  Activity
} from 'lucide-react';

const INDUSTRY_CONFIG = {
  HEALTHCARE: {
    icon: Stethoscope,
    gradient: 'from-emerald-500/20 to-teal-500/10',
    border: 'border-emerald-500/30',
    text: 'text-emerald-700',
    badge: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
  },
  EDUCATION: {
    icon: GraduationCap,
    gradient: 'from-amber-500/20 to-orange-500/10',
    border: 'border-amber-500/30',
    text: 'text-amber-700',
    badge: 'bg-amber-500/10 text-amber-700 border-amber-500/20',
  },
  BANKING: {
    icon: Landmark,
    gradient: 'from-blue-500/20 to-indigo-500/10',
    border: 'border-blue-500/30',
    text: 'text-blue-600',
    badge: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
  },
  GOVERNMENT: {
    icon: Briefcase,
    gradient: 'from-purple-500/20 to-pink-500/10',
    border: 'border-purple-500/30',
    text: 'text-purple-600',
    badge: 'bg-purple-500/10 text-purple-600 border-purple-500/20',
  },
  RETAIL: {
    icon: Store,
    gradient: 'from-rose-500/20 to-orange-500/10',
    border: 'border-rose-500/30',
    text: 'text-rose-600',
    badge: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
  },
  SERVICE_CENTER: {
    icon: Wrench,
    gradient: 'from-cyan-500/20 to-sky-500/10',
    border: 'border-cyan-500/30',
    text: 'text-cyan-600',
    badge: 'bg-cyan-500/10 text-cyan-600 border-cyan-500/20',
  },
  OTHER: {
    icon: Building2,
    gradient: 'from-indigo-500/20 to-purple-500/10',
    border: 'border-indigo-500/30',
    text: 'text-indigo-600',
    badge: 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20',
  },
};

const INDUSTRY_FILTERS = [
  { label: 'All Industries', value: 'ALL' },
  { label: 'Healthcare', value: 'HEALTHCARE' },
  { label: 'Education', value: 'EDUCATION' },
  { label: 'Banking', value: 'BANKING' },
  { label: 'Government', value: 'GOVERNMENT' },
  { label: 'Retail', value: 'RETAIL' },
  { label: 'Service Center', value: 'SERVICE_CENTER' },
];

/** Route the "My Dashboard" link to the correct dashboard by user role. */
function getDashboardPath(user) {
  if (!user) return '/directory';
  const role = user.role;
  if (role === 'SUPER_ADMIN') return '/super-admin/dashboard';
  if (role === 'ORGANIZATION_ADMIN') return '/admin/dashboard';
  if (role === 'STAFF') return '/staff/dashboard';
  return '/customer/dashboard';
}

export default function OrganizationListPage() {
  const { user, isAuthenticated, logout } = useAuth();
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState('ALL');
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const fetchOrganizations = useCallback(async () => {
    try {
      setLoading(true);
      const res = await organizationApi.list({
        search,
        industry: selectedIndustry,
        page: pagination.page,
        limit: 12,
      });
      setOrganizations(res.data.items || []);
      setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      console.error('[OrgList] Failed to load organizations', err);
    } finally {
      setLoading(false);
    }
  }, [search, selectedIndustry, pagination.page]);

  useEffect(() => {
    const timer = setTimeout(fetchOrganizations, 250);
    return () => clearTimeout(timer);
  }, [fetchOrganizations]);

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between selection:bg-brand-500 selection:text-white">
      {/* Top Navbar */}
      <header className="border-b border-border-default/80 bg-bg-card/80 backdrop-blur-xl sticky top-0 z-50 transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 via-indigo-600 to-teal-400 flex items-center justify-center shadow-lg shadow-brand-500/20 ring-1 ring-white/20">
              <Zap className="w-5 h-5 text-text-primary animate-pulse" />
            </div>
            <div>
              <span className="text-lg font-black tracking-tight text-text-primary flex items-center gap-1.5">
                QueueLess
                <span className="text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-600 border border-brand-500/20">
                  Global Directory
                </span>
              </span>
              <p className="text-[11px] text-text-secondary hidden sm:block">Smart Digital Queuing & Appointments</p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {isAuthenticated ? (
              <>
                <Link
                  to={getDashboardPath(user)}
                  className="hidden sm:inline-flex text-xs font-semibold px-3.5 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-secondary border border-border-default hover:border-border-soft transition items-center gap-1.5"
                >
                  <span>My Dashboard</span>
                </Link>
                <div className="text-right hidden sm:block">
                  <p className="text-xs font-semibold text-text-primary">{user?.name}</p>
                  <p className="text-[11px] text-text-muted">{user?.email}</p>
                </div>
                <button
                  onClick={logout}
                  className="text-xs font-semibold px-4 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white shadow-lg shadow-brand-600/30 ring-2 ring-brand-500/20 transition transform hover:-translate-y-0.5"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-xs font-semibold px-4 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white shadow-lg shadow-brand-600/30 ring-2 ring-brand-500/20 transition transform hover:-translate-y-0.5"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="text-xs font-semibold px-4 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white shadow-lg shadow-brand-600/30 transition transform hover:-translate-y-0.5"
                >
                  Join Platform
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default/40 bg-bg-card/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <Breadcrumb items={[{ label: 'Global Directory' }]} />
        </div>
      </div>

      {/* Hero Header & Filter Bar */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full space-y-10">
        <section className="relative rounded-3xl p-8 sm:p-12 overflow-hidden border border-border-default/80 bg-bg-primary/30 shadow-2xl">
          {/* Subtle gradient background */}
          <div className="absolute inset-0 bg-gradient-to-br from-brand-100 via-indigo-50 to-purple-50 pointer-events-none" />

          <div className="relative max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/30 text-brand-600 text-xs font-semibold mb-6 shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-brand-600" />
              <span>Universal Organization Discovery &bull; Zero Wait Times</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-text-primary mb-4 leading-tight">
              Skip The Physical Queue. <br />
              <span className="bg-gradient-to-r from-brand-500 via-indigo-500 to-teal-500 bg-clip-text text-transparent">
                Join Digitally From Anywhere.
              </span>
            </h1>

            <p className="text-text-secondary text-sm sm:text-base mb-8 max-w-2xl mx-auto leading-relaxed">
              Find verified healthcare clinics, academic admissions, banks, and service desks. Get real-time mobile tokens, live countdowns, and schedule appointments without waiting in line.
            </p>

            {/* Smart Search Bar */}
            <div className="relative max-w-xl mx-auto mb-8 group">
              <div className="absolute -inset-1 bg-gradient-to-r from-brand-600 to-indigo-600 rounded-2xl blur opacity-25 group-hover:opacity-60 transition duration-300" />
              <div className="relative flex items-center bg-bg-card border border-border-default/80 rounded-2xl p-1.5 shadow-2xl">
                <Search className="w-5 h-5 text-text-secondary ml-3.5 mr-2 flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Search hospital, university, bank branch, or service..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-transparent px-2 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="mr-2 text-xs text-text-secondary hover:text-text-primary px-2 py-1 rounded-lg bg-bg-card transition"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Industry Filter Pills */}
            <div className="flex items-center justify-center flex-wrap gap-2 pt-2">
              {INDUSTRY_FILTERS.map((filter) => {
                const active = selectedIndustry === filter.value;
                return (
                  <button
                    key={filter.value}
                    onClick={() => {
                      setSelectedIndustry(filter.value);
                      setPagination((prev) => ({ ...prev, page: 1 }));
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 border flex items-center gap-1.5 ${active
                      ? 'bg-brand-600 border-brand-500 text-white shadow-lg shadow-brand-600/30 ring-2 ring-brand-500/20'
                      : 'bg-bg-card/70 border-border-default text-text-secondary hover:border-brand-400 hover:text-brand-600 hover:bg-brand-50 transition-colors'
                      }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Directory Results Heading */}
        <div className="flex items-center justify-between border-b border-border-default pb-4">
          <div className="flex items-center space-x-2">
            <h2 className="text-lg font-bold text-text-primary">Verified Organizations</h2>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-bg-card text-text-secondary border border-border-default">
              {pagination.total} Available
            </span>
          </div>
          <span className="text-xs text-text-secondary hidden sm:inline-block">
            Real-time tokens &amp; queue states updated live
          </span>
        </div>

        {/* Loading Skeletons */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="bg-bg-card/40 border-border-default rounded-3xl p-6 relative overflow-hidden"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-bg-card border-border-default animate-pulse" />
                  <div className="w-20 h-5 rounded-full bg-bg-card animate-pulse" />
                </div>
                <div className="w-3/4 h-6 rounded-lg bg-bg-card animate-pulse mb-3" />
                <div className="w-full h-12 rounded-lg bg-bg-card/60 animate-pulse mb-6" />
                <div className="border-t border-border-default/80 pt-4 flex justify-between">
                  <div className="w-24 h-4 rounded bg-bg-card animate-pulse" />
                  <div className="w-16 h-4 rounded bg-bg-card animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : organizations.length === 0 ? (
          /* Empty State */
          <div className="text-center py-20 bg-bg-card/30 border border-border-default rounded-3xl p-8 max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-3xl bg-bg-card/80 border border-border-default flex items-center justify-center text-text-secondary mx-auto mb-4">
              <Building2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-text-primary mb-2">No Organizations Found</h3>
            <p className="text-xs text-text-secondary mb-6 leading-relaxed">
              We couldn't find any organizations matching "{search}" in the selected industry filter.
            </p>
            <button
              onClick={() => {
                setSearch('');
                setSelectedIndustry('ALL');
              }}
              className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          /* Rich Organizations Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {organizations.map((org) => {
              const config = INDUSTRY_CONFIG[org.industryType] || INDUSTRY_CONFIG.OTHER;
              const IconComponent = config.icon;
              const branchCount = org.branchCount || 1;
              const serviceCount = org.serviceCount || 0;

              return (
                <Link
                  key={org._id}
                  to={`/org/${org.slug}`}
                  className="group relative bg-bg-card/60 hover:bg-bg-card border border-border-default/90 hover:border-brand-500/50 rounded-3xl p-6 transition-all duration-300 hover:shadow-2xl hover:shadow-brand-500/10 hover:-translate-y-1.5 flex flex-col justify-between overflow-hidden backdrop-blur"
                >
                  {/* Subtle Top Gradient Accent */}
                  <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-brand-500/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                  <div>
                    {/* Header Row: Logo & Industry Badge */}
                    <div className="flex items-start justify-between gap-3 mb-5">
                      <div className={`w-13 h-13 rounded-2xl bg-bg-card/90 border border-border-default/80 p-1 flex items-center justify-center group-hover:scale-105 group-hover:border-brand-500/40 transition-all shadow-inner`}>
                        {org.logoUrl ? (
                          <img
                            src={org.logoUrl}
                            alt={org.name}
                            className="w-full h-full object-cover rounded-xl"
                          />
                        ) : (
                          <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${config.gradient} flex items-center justify-center ${config.text}`}>
                            <IconComponent className="w-5 h-5" />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        <span className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-full border ${config.badge}`}>
                          {org.industryType.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] text-emerald-700 font-medium flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Live Queue
                        </span>
                      </div>
                    </div>

                    {/* Organization Identity */}
                    <div className="mb-4">
                      <h3 className="text-lg font-bold text-text-primary group-hover:text-brand-600 transition-colors flex items-center gap-1.5">
                        <span>{org.name}</span>
                        <ShieldCheck className="w-4 h-4 text-brand-600 flex-shrink-0" />
                      </h3>
                      <p className="text-xs text-text-secondary mt-1 leading-relaxed line-clamp-2">
                        {org.branding?.primaryColor ? (
                          <span>Official verified partner with multi-desk virtual queueing.</span>
                        ) : (
                          <span>Instant digital token generation and scheduled appointments enabled.</span>
                        )}
                      </p>
                    </div>

                    {/* Operational Metrics Pills */}
                    <div className="grid grid-cols-2 gap-2 py-3 px-3.5 rounded-2xl bg-bg-card/70 border border-border-default/80 mb-5 text-xs">
                      <div className="flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5 text-brand-600" />
                        <div>
                          <span className="text-[10px] text-text-secondary block uppercase tracking-wider font-semibold">Branches</span>
                          <span className="font-bold text-text-muted">{branchCount} {branchCount === 1 ? 'Location' : 'Locations'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Activity className="w-3.5 h-3.5 text-emerald-700" />
                        <div>
                          <span className="text-[10px] text-text-secondary block uppercase tracking-wider font-semibold">Desks</span>
                          <span className="font-bold text-text-muted">{serviceCount > 0 ? `${serviceCount} Services` : 'Active'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Card Action Footer */}
                  <div className="border-t border-border-default/80 pt-4 flex items-center justify-between text-xs font-semibold text-brand-600 group-hover:text-brand-600 transition-colors">
                    <span className="flex items-center gap-1.5">
                      <span>Explore Desks & Queues</span>
                    </span>
                    <div className="w-7 h-7 rounded-xl bg-bg-card group-hover:bg-brand-600 text-text-secondary group-hover:text-white flex items-center justify-center transition-all group-hover:translate-x-1 shadow-sm">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Modern SaaS Footer */}
      <footer className="border-t border-border-default/80 bg-bg-card/90 py-8 text-center text-xs text-text-secondary">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xs">
              Q
            </div>
            <span className="font-bold text-text-secondary">QueueLess Digital SaaS Platform</span>
          </div>
          <p className="text-[11px] text-text-secondary">
            Real-time queuing, zero crowd latency &bull; Next-Gen Multi-tenant Architecture &copy; 2026
          </p>
        </div>
      </footer>
    </div>
  );
}
