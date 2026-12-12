import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { hierarchyApi } from '../../api/hierarchy.api';
import { organizationApi } from '../../api/organization.api';
import { useSocket } from '../../context/SocketContext';
import Breadcrumb from '../../components/common/Breadcrumb';
import {
  Building2,
  Clock,
  ArrowLeft,
  Ticket,
  Calendar,
  Sparkles,
  Users,
  Radio,
  AlertCircle,
  Zap,
  CheckCircle2,
} from 'lucide-react';

function ServiceCardSkeleton() {
  return (
    <div className="bg-white border border-border-default rounded-3xl p-6 flex flex-col gap-4 relative overflow-hidden shadow-soft">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-bg-secondary border border-border-default animate-pulse" />
          <div className="w-24 h-5 rounded-full bg-bg-secondary animate-pulse" />
        </div>
        <div className="w-20 h-5 rounded-full bg-bg-secondary animate-pulse" />
      </div>
      <div className="w-3/4 h-6 rounded-lg bg-bg-secondary animate-pulse" />
      <div className="w-full h-10 rounded-lg bg-bg-secondary/80 animate-pulse" />
      <div className="w-full h-16 rounded-2xl bg-bg-secondary/80 animate-pulse" />
      <div className="space-y-2">
        <div className="w-full h-10 rounded-xl bg-bg-secondary animate-pulse" />
        <div className="w-full h-8 rounded-xl bg-bg-secondary/70 animate-pulse" />
      </div>
    </div>
  );
}

export default function ServiceSelectionPage() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const branchIdParam = searchParams.get('branchId');

  const [data, setData] = useState(null);
  const [services, setServices] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState(branchIdParam || '');
  const [loading, setLoading] = useState(true);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchOrgAndServices = async () => {
      try {
        setLoading(true);
        setError(null);
        const orgRes = await organizationApi.getBySlug(slug);
        setData(orgRes.data);

        const branches = orgRes.data.branches || [];
        const activeBranch = branchIdParam || (branches.length > 0 ? branches[0]._id : '');
        setSelectedBranchId(activeBranch);

        const params = activeBranch ? { branchId: activeBranch } : {};
        const servicesRes = await hierarchyApi.getPublicServices(orgRes.data.organization._id, params);
        setServices(servicesRes.data || []);
      } catch (err) {
        console.error('[ServiceSelection] Failed to load services', err);
        setError(err.message || 'Unable to load service desks for this organization.');
      } finally {
        setLoading(false);
      }
    };
    fetchOrgAndServices();
  }, [slug, branchIdParam]);

  const { socket, joinRoom, leaveRoom } = useSocket();

  // Stable key of currently visible service IDs
  const serviceIdsKey = services.map((s) => s._id).join(',');

  // Keep all service cards live-synced in real-time
  useEffect(() => {
    if (!socket || !serviceIdsKey) return;

    const ids = serviceIdsKey.split(',').filter(Boolean);
    ids.forEach((id) => {
      joinRoom(`service:${id}`);
    });

    const handleQueueChange = (payload) => {
      if (payload && payload.serviceId) {
        setServices((prev) =>
          prev.map((s) => {
            if (s._id === payload.serviceId) {
              return {
                ...s,
                liveQueue: {
                  ...s.liveQueue,
                  totalWaiting: typeof payload.totalWaiting === 'number' ? payload.totalWaiting : s.liveQueue?.totalWaiting,
                  currentTokenNumber: payload.currentTokenNumber || s.liveQueue?.currentTokenNumber,
                  estimatedWaitMinutes:
                    typeof payload.estimation?.estimatedWaitMinutes === 'number'
                      ? payload.estimation.estimatedWaitMinutes
                      : s.liveQueue?.estimatedWaitMinutes,
                },
              };
            }
            return s;
          })
        );
      }
    };

    socket.on('queue:state_changed', handleQueueChange);

    return () => {
      ids.forEach((id) => {
        leaveRoom(`service:${id}`);
      });
      socket.off('queue:state_changed', handleQueueChange);
    };
  }, [socket, serviceIdsKey, joinRoom, leaveRoom]);

  const handleBranchChange = async (newBranchId) => {
    setSelectedBranchId(newBranchId);
    setSearchParams(newBranchId ? { branchId: newBranchId } : {});
    if (data?.organization?._id) {
      try {
        setServicesLoading(true);
        const params = newBranchId ? { branchId: newBranchId } : {};
        const servicesRes = await hierarchyApi.getPublicServices(data.organization._id, params);
        setServices(servicesRes.data || []);
      } catch (err) {
        console.error('[ServiceSelection] Error filtering by branch', err);
      } finally {
        setServicesLoading(false);
      }
    }
  };

  const organization = data?.organization;
  const branches = data?.branches || [];
  const currentBranch = branches.find((b) => b._id === selectedBranchId) || branches[0];
  const isServicesLoading = servicesLoading;

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <div className="w-14 h-14 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center mb-4 animate-pulse">
          <Zap className="w-7 h-7 text-brand-600" />
        </div>
        <p className="text-sm font-bold text-text-primary mb-1">Loading Service Desks</p>
        <p className="text-xs text-text-muted">Fetching live queue data&hellip;</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between selection:bg-bg-card/20 selection:text-text-primary">
      {/* Header */}
      <header className="border-b border-border-default bg-white/90 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to={`/org/${slug}`}
            className="flex items-center space-x-2 text-xs font-semibold text-text-muted hover:text-text-primary transition group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Branches</span>
          </Link>
          <div className="flex items-center space-x-3">
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-6 h-6 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-700 font-bold text-xs">
                {organization?.name?.charAt(0)}
              </div>
              <span className="text-xs font-bold text-text-primary">{organization?.name}</span>
            </div>
            {currentBranch && (
              <>
                <span className="text-text-muted hidden sm:block">/</span>
                <span className="text-xs text-text-muted font-medium hidden sm:block">
                  {currentBranch.name}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default bg-bg-secondary/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <Breadcrumb
            items={[
              { label: organization?.name || 'Organization', to: `/org/${slug}` },
              { label: 'Service Desks' },
              ...(currentBranch ? [{ label: currentBranch.name }] : []),
            ]}
          />
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 w-full space-y-10">
        {/* Page Hero */}
        <div className="relative rounded-3xl border border-border-default/80 bg-gradient-to-b from-white to-brand-50/40 p-8 sm:p-10 overflow-hidden shadow-soft">
          <div className="absolute top-0 left-1/3 w-80 h-80 bg-brand-100/60 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 right-1/4 w-60 h-60 bg-indigo-100/60 rounded-full blur-3xl pointer-events-none" />

          <div className="relative max-w-2xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-50 border border-brand-200 text-brand-700 text-xs font-semibold mb-5">
              <Sparkles className="w-3.5 h-3.5" /> Live Queue & Appointment Desks
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-text-primary mb-3 leading-tight">
              Choose your{' '}
              <span className="bg-gradient-to-r from-brand-600 to-indigo-600 bg-clip-text text-transparent">service desk</span>
            </h1>
            <p className="text-sm text-text-muted leading-relaxed max-w-lg mx-auto">
              Get a real-time virtual token and skip the physical queue — or schedule an advance appointment for a specific time slot.
            </p>
          </div>
        </div>

        {/* Branch Switcher */}
        {branches.length > 1 && (
          <div>
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-3">
              Filter by Branch Location
            </p>
            <div className="flex items-center flex-wrap gap-2">
              {branches.map((b) => (
                <button
                  key={b._id}
                  onClick={() => handleBranchChange(b._id)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all border flex items-center gap-2 ${selectedBranchId === b._id
                      ? 'bg-brand-600 border-brand-600 text-white shadow-soft'
                      : 'bg-white border-border-default text-text-secondary hover:border-brand-200 hover:text-text-primary hover:bg-brand-50/40'}
                    }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  {b.name}
                  <span className="font-mono text-[10px] opacity-70">({b.code})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="p-4 rounded-xl bg-danger/10 border border-danger/20 text-danger flex items-center gap-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Services Section Heading */}
        <div className="flex items-center justify-between border-b border-border-default/80 pb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-text-primary">Available Desks</h2>
            {!isServicesLoading && (
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-bg-secondary text-text-secondary border border-border-default">
                {services.length} desks
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
            <span className="w-2 h-2 rounded-full bg-status-success/30 animate-pulse" />
            Queue data live
          </div>
        </div>

        {/* Services Grid */}
        {isServicesLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => <ServiceCardSkeleton key={i} />)}
          </div>
        ) : !loading && services.length === 0 ? (
          /* Empty State */
          <div className="text-center py-20 border border-border-default rounded-3xl bg-bg-card/30 p-8 max-w-lg mx-auto">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-bg-card border border-border-default flex items-center justify-center mb-4">
              <Building2 className="w-8 h-8 text-text-muted" />
            </div>
            <h3 className="text-lg font-bold text-text-primary mb-2">No Active Desks Found</h3>
            <p className="text-sm text-text-muted leading-relaxed mb-6">
              This branch hasn't published any active service counters yet. Please try a different branch or check back shortly.
            </p>
            <Link
              to={`/org/${slug}`}
              className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold shadow-soft transition inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> View All Branches
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {services.map((s) => {
              const live = s.liveQueue || {};
              const waiting = live.totalWaiting || 0;
              const currentToken = live.currentTokenNumber;
              const estWait = live.estimatedWaitMinutes || 0;
              const isClosed = live.status === 'CLOSED';
              const isBusy = waiting > 10;

              return (
                <div
                  key={s._id}
                  className={`group relative bg-bg-card/70 hover:bg-bg-card border rounded-3xl p-6 backdrop-blur transition-all duration-300 hover:shadow-soft hover:-translate-y-1.5 flex flex-col justify-between overflow-hidden ${isClosed
                      ? 'border-border-default/80 opacity-75'
                      : 'border-border-default/90 hover:border-accent-primary/50 hover:shadow-accent-primary/10'
                    }`}
                >
                  {/* Top Accent Line */}
                  <div
                    className={`absolute top-0 inset-x-0 h-0.5 transition-opacity ${isClosed
                        ? 'bg-border-default/50 opacity-50'
                        : 'bg-gradient-to-r from-transparent via-accent-primary/60 to-transparent opacity-0 group-hover:opacity-100'
                      }`}
                  />

                  <div>
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center">
                          <span className="text-brand-600 font-mono font-black text-sm">{s.prefix}</span>
                        </div>
                        <span className="text-[10px] font-semibold text-text-secondary bg-bg-secondary px-2.5 py-1 rounded-full border border-border-default">
                          {s.departmentId?.name || 'General Desk'}
                        </span>
                      </div>

                      <span
        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border flex items-center gap-1.5 ${isClosed
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : isBusy
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${isClosed
                              ? 'bg-rose-400'
                              : isBusy
                                ? 'bg-amber-500 animate-pulse'
                                : 'bg-emerald-500 animate-pulse'
                            }`}
                        />
                        {isClosed ? 'Closed' : isBusy ? 'Busy' : 'Open'}
                      </span>
                    </div>

                    {/* Title & Description */}
                    <h3 className="font-bold text-text-primary text-lg group-hover:text-brand-600 transition-colors mb-1.5 leading-tight">
                      {s.name}
                    </h3>
                    <p className="text-xs text-text-muted leading-relaxed mb-5">
                      {s.description || 'Standard service processing with digital token issuance and real-time status tracking.'}
                    </p>

                    {/* Live Queue Metrics */}
                    <div className="grid grid-cols-3 gap-2 p-4 rounded-2xl bg-bg-secondary/60 border border-border-default mb-5">
                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 mb-0.5">
                          <Users className="w-3 h-3 text-brand-600" />
                          <span className="text-[10px] uppercase text-text-muted font-semibold tracking-wider">Waiting</span>
                        </div>
                        <span className="text-sm font-black text-text-primary">{waiting}</span>
                      </div>

                      <div className="text-center border-x border-border-default">
                        <div className="flex items-center justify-center gap-1 mb-0.5">
                          <Radio className="w-3 h-3 text-brand-600" />
                          <span className="text-[10px] uppercase text-text-muted font-semibold tracking-wider">Serving</span>
                        </div>
                        <span className="text-sm font-black text-text-primary font-mono">
                          {currentToken || '—'}
                        </span>
                      </div>

                      <div className="text-center">
                        <div className="flex items-center justify-center gap-1 mb-0.5">
                          <Clock className="w-3 h-3 text-brand-600" />
                          <span className="text-[10px] uppercase text-text-muted font-semibold tracking-wider">Wait</span>
                        </div>
                        <span className="text-sm font-black text-text-primary">
                          {waiting === 0 ? '~0m' : `~${estWait}m`}
                        </span>
                      </div>
                    </div>

                    {/* Instant availability message */}
                    {waiting === 0 && !isClosed && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 mb-4">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                        <span className="text-xs font-semibold text-emerald-700">
                          No queue — immediate service available!
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-2">
                    <Link
                      to={`/join/${slug}/${s._id}`}
                      className={`w-full py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition ${isClosed
                          ? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed pointer-events-none'
                          : 'bg-brand-600 hover:bg-brand-700 text-white shadow-soft'}
                        }`}
                      >
                        <Ticket className="w-4 h-4" />
                        <span>{isClosed ? 'Desk Currently Closed' : 'Get Virtual Token'}</span>
                      </Link>

                    {organization?.settings?.allowAppointments !== false && s.allowAppointments !== false && !isClosed && (
                      <Link
                        to={`/book/${slug}/${s._id}`}
                        className="w-full py-2.5 rounded-xl bg-white hover:bg-bg-secondary text-text-primary text-sm font-semibold flex items-center justify-center gap-2 border border-border-default transition"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Schedule Appointment</span>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <footer className="border-t border-border-default bg-white py-6 text-center text-[11px] text-text-muted">
        QueueLess Platform &bull; Powered by Real-Time Virtual Queuing &copy; 2026
      </footer>
    </div>
  );
}