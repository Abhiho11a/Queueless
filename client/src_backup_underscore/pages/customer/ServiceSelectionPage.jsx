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
    <div className="bg-bg-card/50 border border-border-default rounded-3xl p-6 flex flex-col gap-4 relative overflow-hidden">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-bg-card/30 border border-border-default animate-pulse" />
          <div className="w-24 h-5 rounded-full bg-bg-card/30 animate-pulse" />
        </div>
        <div className="w-20 h-5 rounded-full bg-bg-card/30 animate-pulse" />
      </div>
      <div className="w-3/4 h-6 rounded-lg bg-bg-card/30 animate-pulse" />
      <div className="w-full h-10 rounded-lg bg-bg-card/30/50 animate-pulse" />
      <div className="w-full h-16 rounded-2xl bg-bg-card/30/50 animate-pulse" />
      <div className="space-y-2">
        <div className="w-full h-10 rounded-xl bg-bg-card/30 animate-pulse" />
        <div className="w-full h-8 rounded-xl bg-bg-card/30/60 animate-pulse" />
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
        <div className="w-14 h-14 rounded-2xl bg-bg-card/40 border border-border-default flex items-center justify-center mb-4 shadow-md shadow-bg-bg-primary/20 animate-pulse">
          <Zap className="w-7 h_7 text-accent-primary" />
        </div>
        <p className="text-sm font-bold text-text-primary mb-1">Loading Service Desks</p>
        <p className="text-xs text-text-muted/50">Fetching live queue data&hellip;</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between selection:bg-bg-card/20 selection:text-text-primary">
      {/* Header */}
      <header className="border-b border-border-default/80 bg-bg-card/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            to={`/org/${slug}`}
            className="flex items-center space-x-2 text-xs font-semibold text-text-muted/40 hover:text-text-primary transition group"
          >
            <ArrowLeft className="w-4 h_4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Branches</span>
          </Link>
          <div className="flex items-center space-x-3">
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-6 h_6 rounded-xl bg-bg-card/30 border border-border-default flex items-center justify-center text-accent-primary font-bold text-xs shadow-sm">
                {organization?.name?.charAt(0)}
              </div>
              <span className="text-xs font-bold text-text-primary">{organization?.name}</span>
            </div>
            {currentBranch && (
              <>
                <span className="text-text-muted/40 hidden sm:block">/</span>
                <span className="text-xs text-text-muted/40 font-medium hidden sm:block">
                  {currentBranch.name}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default/40 bg-bg-card/40">
        <div className="max-w-7xl mx-auto px_4 sm:px_6 lg:px_8 py_2_5">
          <Breadcrumb
            items={[
              { label: organization?.name || 'Organization', to: `/org/${slug}` },
              { label: 'Service Desks' },
              ...(currentBranch ? [{ label: currentBranch.name }] : []),
            ]}
          />
        </div>
      </div>

      <main className="max-w-7xl mx-auto px_4 sm:px_6 lg:px_8 py_10 flex-1 w-full space-y_10">
        {/* Page Hero */}
        <div className="relative rounded-3xl border border-border-default/80 bg-gradient-to-b from-bg-bg-card/80 to-bg-bg-card/90 p_8 sm:p_10 overflow-hidden shadow-md">
          <div className="absolute top-0 left-1/3 w-80 h-80 bg-accent-primary/5 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 right-1/4 w-60 h_60 bg-bg-primary/5 rounded-full blur-3xl pointer-events-none" />

          <div className="relative max-w-2xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 px-3.5 py_1.5 rounded-full bg-accent-primary/10 border border-accent-primary/25 text-accent-primary/60 text-xs font-semibold mb_5">
              <Sparkles className="w_3.5 h_3.5" /> Live Queue & Appointment Desks
            </div>
            <h1 className="text_3xl sm:text_4xl font-black text-text-primary mb_3 leading-tight">
              Choose Your
              <span className="bg-gradient-to-r from-accent-primary/30 to-text-text-primary/30 bg-clip-text text-transparent">
                Service Desk
              </span>
            </h1>
            <p className="text-sm text-text-muted/40 leading-relaxed max-w-lg mx-auto">
              Get a real-time virtual token and skip the physical queue — or schedule an advance appointment for a specific time slot.
            </p>
          </div>
        </div>

        {/* Branch Switcher */}
        {branches.length > 1 && (
          <div>
            <p className="text-xs font-semibold text-text-muted/40 uppercase tracking-wider mb_3">
              Filter by Branch Location
            </p>
            <div className="flex items-center flex-wrap gap_2">
              {branches.map((b) => (
                <button
                  key={b._id}
                  onClick={() => handleBranchChange(b._id)}
                  className={`px_4 py_2 rounded-xl text-xs font-semibold transition-all border flex items-center gap_2 ${selectedBranchId === b._id
                      ? 'bg-accent-primary/20 border-accent-primary/40 text-accent-primary shadow-lg shadow-accent-primary/30 ring-2 ring-accent-primary/20'
                      : 'bg-bg-card/60 border-border-default text-text-muted/40 hover:border-border-default/60 hover:text-text-primary hover:bg-bg-card/70'}
                    }`}
                >
                  <Building2 className="w_3.5 h_3.5" />
                  {b.name}
                  <span className="font-mono text_[10px] opacity_70">({b.code})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="p_4 rounded-xl bg-danger/10 border border-danger/20 text-danger/80 flex items-center gap_3">
            <AlertCircle className="w_5 h_5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Services Section Heading */}
        <div className="flex items-center justify-between border-b border-border-default/80 pb_4">
          <div className="flex items-center gap_2">
            <h2 className="text_base font-bold text_text-primary">Available Desks</h2>
            {!isServicesLoading && (
              <span className="text_[10px] font-mono font-bold px_2 py_0_5 rounded-full bg_bg-card text_text-muted/40 border border-border-default">
                {services.length} desks
              </span>
            )}
          </div>
          <div className="flex items-center gap_1.5 text_[11px] text_text-muted/50">
            <span className="w_2 h_2 rounded-full bg-status-success/30 animate-pulse" />
            Queue data live
          </div>
        </div>

        {/* Services Grid */}
        {isServicesLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap_6">
            {[1, 2, 3].map((i) => <ServiceCardSkeleton key={i} />)}
          </div>
        ) : !loading && services.length === 0 ? (
          /* Empty State */
          <div className="text-center py_20 border border-border-default rounded-3xl bg_bg-card/30 p_8 max-w-lg mx_auto">
            <div className="w_16 h_16 mx_auto rounded-3xl bg_bg-card border border-border-default flex items-center justify-center mb_4">
              <Building2 className="w_8 h_8 text-text-muted" />
            </div>
            <h3 className="text-lg font-bold text_text-primary mb_2">No Active Desks Found</h3>
            <p className="text-xs text_text-muted/40 leading-relaxed mb_6">
              This branch hasn't published any active service counters yet. Please try a different branch or check back shortly.
            </p>
            <Link
              to={`/org/${slug}`}
              className="px_4 py_2.5 rounded-xl bg_bg-card/60 hover:bg_bg-card/70 text_text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap_2"
            >
              <ArrowLeft className="w_3.5 h_3.5" /> View All Branches
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap_6">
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
                  className={`group relative bg-bg-card/70 hover:bg-bg-card border rounded-3xl p_6 backdrop-blur transition-all duration_300 hover:shadow-md hover:-translate-y_1.5 flex flex-col justify-between overflow-hidden ${isClosed
                      ? 'border-border-default/80 opacity_75'
                      : 'border-border-default/90 hover:border-accent-primary/50 hover:shadow-accent-primary/10'
                    }`}
                >
                  {/* Top Accent Line */}
                  <div
                    className={`absolute top-0 inset-x-0 h_0.5 transition-opacity ${isClosed
                        ? 'bg-border-default/50 opacity_50'
                        : 'bg-gradient-to-r from-transparent via-accent-primary/60 to-transparent opacity_0 group-hover:opacity_100'
                      }`}
                  />

                  <div>
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb_4">
                      <div className="flex items-center gap_2">
                        <div className="w_10 h_10 rounded-xl bg-accent-primary/10 border border-accent-primary/20 flex items-center justify-center">
                          <span className="text-accent-primary font-mono font-black text-sm">{s.prefix}</span>
                        </div>
                        <span className="text_[10px] font-semibold text_text-muted/40 bg-bg-card/70 px_2.5 py_1 rounded-full border border-border-default/60">
                          {s.departmentId?.name || 'General Desk'}
                        </span>
                      </div>

                      <span
        className={`px_2.5 py_1 rounded-full text_[10px] font-bold border flex items-center gap_1.5 ${isClosed
                            ? 'bg-danger/10 text-danger/60 border-danger/20'
                            : isBusy
                              ? 'bg-warning/10 text-warning/80 border-warning/30'
                              : 'bg-status-success/10 text-status-success border-status-success/20'
                        }`}
                      >
                        <span
                          className={`w_1.5 h_1.5 rounded-full ${isClosed
                              ? 'bg-danger/300'
                              : isBusy
                                ? 'bg-warning/400 animate-pulse'
                                : 'bg-status-success/400 animate-pulse'
                            }`}
                        />
                        {isClosed ? 'Closed' : isBusy ? 'Busy' : 'Open'}
                      </span>
                    </div>

                    {/* Title & Description */}
                    <h3 className="font-bold text-text-primary text-lg group-hover:text-accent-primary transition-colors mb_1.5 leading-tight">
                      {s.name}
                    </h3>
                    <p className="text-xs text_text-muted/40 leading-relaxed mb_5">
                      {s.description || 'Standard service processing with digital token issuance and real-time status tracking.'}
                    </p>

                    {/* Live Queue Metrics */}
                    <div className="grid grid-cols-3 gap_2 p_3 rounded-2xl bg-bg-card/50 border border-border-default/80 mb_5">
                      <div className="text-center">
                        <div className="flex items-center justify-center gap_1 mb_0.5">
                          <Users className="w_3 h_3 text-accent-primary" />
                          <span className="text_[9px] uppercase text_text-muted/50 font-semibold tracking-wider">Waiting</span>
                        </div>
                        <span className="text-sm font-black text-text-primary">{waiting}</span>
                      </div>

                      <div className="text-center border-x border-border-default">
                        <div className="flex items-center justify-center gap_1 mb_0.5">
                          <Radio className="w_3 h_3 text-accent-primary" />
                          <span className="text_[9px] uppercase text_text-muted/50 font-semibold tracking-wider">Serving</span>
                        </div>
                        <span className="text-sm font-black text-text-primary font-mono">
                          {currentToken || '—'}
                        </span>
                      </div>

                      <div className="text-center">
                        <div className="flex items-center justify-center gap_1 mb_0.5">
                          <Clock className="w_3 h_3 text-accent-primary" />
                          <span className="text_[9px] uppercase text_text-muted/50 font-semibold tracking-wider">Wait</span>
                        </div>
                        <span className="text-sm font-black text-text-primary">
                          {waiting === 0 ? '~0m' : `~${estWait}m`}
                        </span>
                      </div>
                    </div>

                    {/* Instant availability message */}
                    {waiting === 0 && !isClosed && (
                      <div className="flex items-center gap_2 px_3 py_2 rounded-xl bg_status-success/10 border border_status-success/20 mb_4">
                        <CheckCircle2 className="w_4 h_4 text_status-success flex-shrink-0" />
                        <span className="text-xs font-semibold text_status-success">
                          No queue — immediate service available!
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y_2">
                    <Link
                      to={`/join/${slug}/${s._id}`}
                      className={`w-full py_3 rounded-xl text-text-primary text-xs font-bold flex items-center justify-center gap_2 shadow-lg transition transform ${isClosed
                          ? 'bg-bg-card/30 border border-border-default/60 text-text-muted/40 cursor-not-allowed pointer-events-none'
                          : 'bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold flex items-center justify-center gap_2 shadow-lg shadow-accent-primary/25 transition'}
                        }`}
                      >
                        <Ticket className="w_4 h_4" />
                        <span>{isClosed ? 'Desk Currently Closed' : 'Get Virtual Token'}</span>
                      </Link>

                    {organization?.settings?.allowAppointments !== false && s.allowAppointments !== false && !isClosed && (
                      <Link
                        to={`/book/${slug}/${s._id}`}
                        className="w-full py_2.5 rounded-xl bg_bg-card/70 hover:bg_bg-card/80 text_text-primary text-xs font-semibold flex items-center justify-center gap_2 border border-border-default/80 hover:border-border-default/60 transition"
                      >
                        <Calendar className="w_3.5 h_3.5" />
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

      <footer className="border-t border-border-default/80 bg-bg-primary py_6 text-center text_[11px] text-text-muted/50">
        QueueLess Platform &bull; Powered by Real-Time Virtual Queuing &copy; 2026
      </footer>
    </div>
  );
}