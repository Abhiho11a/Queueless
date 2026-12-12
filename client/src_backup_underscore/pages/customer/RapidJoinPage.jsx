import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { organizationApi } from '../../api/organization.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import { queueApi } from '../../api/queue.api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import CounterCards from '../../components/customer/CounterCards';
import Breadcrumb from '../../components/common/Breadcrumb';
import {
  Zap,
  Ticket,
  User,
  Phone,
  Mail,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowLeft,
  ShieldCheck,
  ChevronRight,
  Users,
  Clock,
} from 'lucide-react';

/**
 * RapidJoinPage — Counter-wise token booking (simplified architecture).
 *
 * Flow: Organization → Available Counters → Select Counter → Customer Details → Token.
 * Legacy service links (/join/:slug/:serviceId) still work: when a serviceId
 * param is present, counters are filtered to those supporting that service.
 */
export default function RapidJoinPage() {
  const { slug, serviceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, joinRoom, leaveRoom } = useSocket();

  const [organization, setOrganization] = useState(null);
  const [service, setService] = useState(null);
  const [counters, setCounters] = useState([]);
  const [selectedCounterId, setSelectedCounterId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Form state
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');

  const fetchCounters = useCallback(async (orgId, svc) => {
    const countersRes = await hierarchyApi.getPublicCounters(orgId);
    const allCounters = countersRes.data || [];

    // Legacy service-scoped links: only counters supporting the service.
    const scoped = svc
      ? allCounters.filter((c) => (c.supportedServiceIds || []).some((s) => (s._id || s) === svc._id))
      : allCounters;

    // Enrich each counter with live waiting count / ETA / serving token.
    const enriched = await Promise.all(
      scoped.map(async (c) => {
        try {
          const statsRes = await hierarchyApi.getCounterLiveStats(c._id);
          const stats = statsRes.data || {};
          return {
            ...c,
            waitingCount: stats.totalWaiting ?? 0,
            estimatedWaitMinutes: stats.estimatedWaitMinutes ?? 0,
            currentServingToken: stats.currentTokenNumber || null,
          };
        } catch {
          return { ...c, waitingCount: 0, estimatedWaitMinutes: 0, currentServingToken: null };
        }
      })
    );

    setCounters(enriched);

    // Preselect when only one eligible counter exists.
    const eligible = enriched.filter((c) => c.status === 'ACTIVE');
    if (eligible.length === 1) {
      setSelectedCounterId(eligible[0]._id);
    }
    return enriched;
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const orgRes = await organizationApi.getBySlug(slug);
        const org = orgRes.data.organization;
        setOrganization(org);

        let svc = null;
        if (serviceId) {
          const servicesRes = await hierarchyApi.getPublicServices(org._id);
          const allServices = servicesRes.data || [];
          const target = serviceId.toLowerCase();
          svc = allServices.find((s) => {
            if (s._id === serviceId) return true;
            if (s.prefix?.toLowerCase() === target) return true;
            const slugName = s.name?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            if (slugName === target) return true;
            return false;
          }) || null;
          setService(svc);
        }

        await fetchCounters(org._id, svc);
      } catch {
        setError('Failed to resolve queue location. Please go back and try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [slug, serviceId, fetchCounters]);

  // Real-time counter updates via Socket.IO (PII-free payloads only).
  useEffect(() => {
    if (!socket || !organization?._id) return;
    const room = `service:${organization._id}`;
    joinRoom(room);

    const handleCounterState = (payload) => {
      if (!payload?.counters) return;
      setCounters((prev) =>
        prev.map((c) => {
          const update = payload.counters.find((u) => String(u._id) === String(c._id));
          if (!update) return c;
          return {
            ...c,
            status: update.status || c.status,
            waitingCount: typeof update.waitingCount === 'number' ? update.waitingCount : c.waitingCount,
            estimatedWaitMinutes:
              typeof update.estimatedWaitMinutes === 'number' ? update.estimatedWaitMinutes : c.estimatedWaitMinutes,
            currentServingToken: update.currentServingToken ?? c.currentServingToken,
          };
        })
      );
    };

    socket.on('queue:counter_state_changed', handleCounterState);
    return () => {
      socket.off('queue:counter_state_changed', handleCounterState);
      leaveRoom(room);
    };
  }, [socket, organization?._id, joinRoom, leaveRoom]);

  const handleSelectCounter = (counterId) => {
    setSelectedCounterId(counterId);
    setError(null);
  };

  const selectedCounter = counters.find((c) => String(c._id) === String(selectedCounterId)) || null;
  const eligibleCounters = counters.filter((c) => c.status === 'ACTIVE');
  const requiresSelection = eligibleCounters.length > 1;
  const totalWaiting = counters.reduce((sum, c) => sum + (c.waitingCount || 0), 0);

  const handleJoinQueue = async (e) => {
    e.preventDefault();
    if (!customerName.trim()) return;

    if (requiresSelection && !selectedCounterId) {
      setError('Please select a counter before issuing your ticket.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const res = await queueApi.joinQueue({
        // Counter-wise booking: counterId is primary; serviceId only for legacy links.
        // organizationId scopes the counter to this tenant (backend-validated).
        ...(selectedCounterId ? { counterId: selectedCounterId } : {}),
        ...(organization?._id ? { organizationId: organization._id } : {}),
        ...(service?._id ? { serviceId: service._id } : {}),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
      });

      const entryId = res.data.entry._id;
      if (res.data.trackToken) {
        sessionStorage.setItem(`queueless_tracktoken_${entryId}`, res.data.trackToken);
      }
      navigate(`/ticket/${entryId}`, { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to issue ticket. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  /* ─── Loading ──────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center gap_4">
        <div className="relative w-16 h_16">
          <div className="absolute inset-0 rounded-2xl bg-accent-primary/5 animate-ping" />
          <div className="relative w-16 h_16 rounded-2xl bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse">
            <Zap className="w_8 h_8 text-accent-primary" />
          </div>
        </div>
        <div className="text-center">
          <p className="text-sm font-bold text-text-primary mb_1">Preparing Queue</p>
          <p className="text-xs text-text-muted/50">Loading live counter information&hellip;</p>
        </div>
      </div>
    );
  }

  /* ─── Error ────────────────────────────────────────────── */
  if (error && !organization) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center p_6 text-center gap_4">
        <div className="w_14 h_14 rounded-2xl bg-danger/10 border border-border-default/60 flex items-center justify-center">
          <AlertCircle className="w_7 h_7 text-danger" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-text-primary mb_2">Organization Not Found</h2>
          <p className="text-xs text-text-muted/50 max-w-sm">{error}</p>
        </div>
        <Link
          to={`/org/${slug}`}
          className="px_4 py_2 rounded-xl bg-bg-card/60 hover:bg-bg-card/70 text-text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap_2"
        >
          <ArrowLeft className="w_3.5 h_3.5" /> Back to Organization
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col selection:bg-bg-card/20 selection:text-text-primary">
      {/* Header */}
      <header className="border-b border-border-default/80 bg-bg-card/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-lg mx-auto px_4 h_14 flex items-center justify-between">
          <Link
            to={`/org/${slug}`}
            className="flex items-center gap_1.5 text-xs font-semibold text_text-muted/40 hover:text_text-primary transition group"
          >
            <ArrowLeft className="w_4 h_4 group-hover:-translate-x_1 transition-transform" />
            <span>Back to Organization</span>
          </Link>
          <div className="flex items-center space-x_2">
            <div className="w-6 h_6 rounded-xl bg-bg-card/30 border border-border-default flex items-center justify-center">
              <Zap className="w_3.5 h_3.5 text-accent-primary" />
            </div>
            <span className="text-sm font-black tracking-tight text-text-primary">QueueLess</span>
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default/40 bg-bg-card/40">
        <div className="max-w-lg mx-auto px_4 py_2_5">
          <Breadcrumb
            items={[
              { label: organization?.name || 'Organization', to: `/org/${slug}` },
              ...(service ? [{ label: service.name, to: `/org/${slug}/services` }] : []),
              { label: 'Get Your Ticket' },
            ]}
          />
        </div>
      </div>

      <main className="max-w-lg mx-auto px_4 py_8 flex-1 w-full flex flex-col gap_6">
        {/* Organization summary */}
        <div className="bg-bg-card/60 border border-border-default/80 rounded-3xl p_5 sm:p_6 backdrop-blur-xl relative overflow-hidden shadow-md">
          <div className="absolute top-0 right-0 w-48 h_48 bg-accent-primary/5 rounded-full blur-2xl pointer-events-none" />
          <div className="relative">
            <h2 className="text-lg sm:text-xl font-black text-text-primary tracking-tight leading-snug">
              {organization?.name || 'Organization'}
            </h2>
            {service && (
              <p className="text-xs text_text-muted/40 mt_0.5">{service.name}</p>
            )}
            <div className="flex flex-wrap items-center gap_2 mt_3 text-sm">
              <div className="inline-flex items-center gap_1.5 font-bold text_text-primary bg-bg-card/40 border border-border-default/60 px_3 py_1.5 rounded-xl">
                <Users className="w_4 h_4 text-accent-primary flex-shrink-0" />
                <span className="text-base text_text-primary font-black tracking-tight">{totalWaiting}</span>
                <span className="text-xs text_text-muted/40 font-semibold">
                  {totalWaiting === 1 ? 'person waiting' : 'people waiting'}
                </span>
              </div>
              <div className="inline-flex items-center gap_1.5 font-bold text_text-muted/40 bg-bg-card/40 border border-border-default/60 px_3 py_1.5 rounded-xl">
                <Clock className="w_4 h_4 text-accent-primary flex-shrink-0" />
                <span className="text-xs text_text-muted/40 font-semibold">across {eligibleCounters.length} active counters</span>
              </div>
            </div>
          </div>
        </div>

        {/* Counter Selection Section */}
        <section className="bg-bg-card/60 border border-border-default/80 rounded-3xl p_6 shadow-md backdrop-blur">
          <div className="mb_4">
            <h2 className="text-lg font-bold text_text-primary mb_1">Choose Your Counter</h2>
            <p className="text-xs text_text-muted/40">
              Compare live waiting counts and estimated wait times, then select a counter.
              Your ticket will be issued for that counter.
            </p>
          </div>
          <CounterCards
            counters={counters}
            selectedCounterId={selectedCounterId}
            onSelectCounter={handleSelectCounter}
          />
        </section>

        {/* Main Join Form Card */}
        <div className="bg-bg-card/60 border border-border-default/80 rounded-3xl p_6 shadow-2xl backdrop-blur relative overflow-hidden">
          <div className="absolute top-0 right-0 w_40 h_40 bg-accent-primary/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative">
            <div className="text-center mb_7">
              <div className="inline-flex items-center gap_2 px_3.5 py_1.5 rounded-full bg-accent-primary/10 border border-accent-primary/25 text-accent-primary/60 text-xs font-semibold mb_4">
                <Sparkles className="w_3.5 h_3.5" /> Free Instant Digital Token
              </div>
              <h1 className="text_2xl font-black text-text-primary mb_1">Get Your Ticket</h1>
              <p className="text-xs text_text-muted/40">
                No app required. Enter your details to join the virtual queue.
              </p>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="p_3.5 rounded-2xl bg-danger/10 border border-danger/20 text-danger/80 flex items-start gap_2.5 mb_5">
                <AlertCircle className="w_4 h_4 flex-shrink-0 mt_0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {/* Pre-fill notice for logged-in users */}
            {user && (
              <div className="p_3 rounded-xl bg-accent-primary/8 border border-accent-primary/20 text-xs text-accent-primary/60 flex items-center gap_2 mb_5">
                <ShieldCheck className="w_4 h_4 flex-shrink-0" />
                <span>
                  Joining as <strong className="text-text-primary">{user.name}</strong> — details pre-filled from your account.
                </span>
              </div>
            )}

            {/* Selected counter summary */}
            {selectedCounter && (
              <div className="p_3 rounded-xl bg-accent-primary/8 border border-accent-primary/20 text-xs text-accent-primary/60 flex items-center gap_2 mb_5">
                <ShieldCheck className="w_4 h_4 flex-shrink-0" />
                <span>
                  Selected counter: <strong className="text-text-primary">{selectedCounter.name || selectedCounter.counterNumber}</strong>
                  {selectedCounter.category ? <> · {selectedCounter.category}</> : null}
                </span>
              </div>
            )}

            <form onSubmit={handleJoinQueue} className="space-y_4">
              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text_text_muted/40 mb_1.5">
                  Full Name <span className="text_accent-primary">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left_3.5 top_1/2 -translate-y_1/2 w_4 h_4 text_accent-primary" />
                  <input
                    type="text"
                    placeholder="e.g. Rahul Sharma"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                    className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_10 pr_4 py_2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              {/* Phone */}
              <div>
                <label className="block text-xs font-semibold text_text_muted/40 mb_1.5">
                  Phone Number
                  <span className="text_text-muted/50 font_normal ml_1">(for SMS alerts)</span>
                </label>
                <div className="relative">
                  <Phone className="absolute left_3.5 top_1/2 -translate-y_1/2 w_4 h_4 text_accent-primary" />
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_10 pr_4 py_2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text_text_muted/40 mb_1.5">
                  Email Address
                  <span className="text_text-muted/50 font_normal ml_1">(optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left_3.5 top_1/2 -translate-y_1/2 w_4 h_4 text_accent-primary" />
                  <input
                    type="email"
                    placeholder="you@email.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_10 pr_4 py_2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={submitting || !customerName.trim()}
                className={`w-full py_3.5 rounded_2xl text_text-primary text-xs font-bold flex items-center justify-center gap_2.5 shadow-lg transition-all duration_200 mt_2 ${submitting || !customerName.trim()
                  ? 'bg-bg-card/30 border border-border-default/60 text_text_muted/40 cursor-not-allowed'
                  : 'bg-accent-primary/20 hover:bg-accent-primary/30 text_text-primary text-xs font-semibold flex items-center justify-center gap_2.5 shadow-lg shadow-accent-primary/25 transition'}
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w_5 h_5 animate_spin" />
                    <span>Issuing Ticket&hellip;</span>
                  </>
                ) : (
                  <>
                    <Ticket className="w_5 h_5" />
                    <span>Issue Digital Ticket</span>
                    <ChevronRight className="w_4 h_4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Trust Badges */}
        <div className="grid grid-cols-3 gap_3 text-center">
          {[
            { icon: Zap, label: 'Instant Token', sub: 'No wait for ticket' },
            { icon: ShieldCheck, label: 'Secure & Private', sub: 'Data protected' },
            { icon: CheckCircle2, label: 'Free Forever', sub: 'No account needed' },
          ].map(({ icon: Icon, label, sub }) => (
            <div key={label} className="bg-bg-card/40 border border-border-default/60 rounded-2xl p_3">
              <Icon className="w_4 h_4 text-accent-primary mx-auto mb_1" />
              <p className="text_[10px] font-bold text_text-primary">{label}</p>
              <p className="text_[9px] text_text-muted/50 mt_0.5">{sub}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-border-default/80 bg-bg-primary py_4 text-center text_[11px] text_text-muted/50">
        QueueLess Platform &copy; 2026
      </footer>
    </div>
  );
}