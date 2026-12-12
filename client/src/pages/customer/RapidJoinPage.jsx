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
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center gap-4">
        <div className="relative w-16 h-16">
          <div className="absolute inset-0 rounded-2xl bg-brand-100/60 animate-ping" />
          <div className="relative w-16 h-16 rounded-2xl bg-brand-100 border border-brand-200 flex items-center justify-center animate-pulse">
            <Zap className="w-8 h-8 text-brand-600" />
          </div>
        </div>
        <div className="text-center">
          <p className="text-sm font-bold text-text-primary mb-1">Preparing Queue</p>
          <p className="text-xs text-text-muted">Loading live counter information&hellip;</p>
        </div>
      </div>
    );
  }

  /* ─── Error ────────────────────────────────────────────── */
  if (error && !organization) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-danger/10 border border-border-default/60 flex items-center justify-center">
          <AlertCircle className="w-7 h-7 text-danger" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-text-primary mb-2">Organization Not Found</h2>
          <p className="text-xs text-text-muted max-w-sm">{error}</p>
        </div>
        <Link
          to={`/org/${slug}`}
          className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition inline-flex items-center gap-2 shadow-soft"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Organization
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col selection:bg-bg-card/20 selection:text-text-primary">
      {/* Header */}
      <header className="border-b border-border-default bg-white/90 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link
            to={`/org/${slug}`}
            className="flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-text-primary transition group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
            <span>Back to Organization</span>
          </Link>
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded-xl bg-brand-100 border border-brand-200 flex items-center justify-center">
              <Zap className="w-3.5 h-3.5 text-brand-600" />
            </div>
            <span className="text-sm font-black tracking-tight text-text-primary">QueueLess</span>
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default bg-bg-secondary/40">
        <div className="max-w-lg mx-auto px-4 py-2.5">
          <Breadcrumb
            items={[
              { label: organization?.name || 'Organization', to: `/org/${slug}` },
              ...(service ? [{ label: service.name, to: `/org/${slug}/services` }] : []),
              { label: 'Get Your Ticket' },
            ]}
          />
        </div>
      </div>

      <main className="max-w-lg mx-auto px-4 py-8 flex-1 w-full flex flex-col gap-6">
        {/* Organization summary */}
        <div className="bg-white border border-border-default rounded-3xl p-5 sm:p-6 relative overflow-hidden shadow-soft">
          <div className="absolute top-0 right-0 w-48 h-48 bg-brand-100/60 rounded-full blur-2xl pointer-events-none" />
          <div className="relative">
            <h2 className="text-lg sm:text-xl font-black text-text-primary tracking-tight leading-snug">
              {organization?.name || 'Organization'}
            </h2>
            {service && (
              <p className="text-xs text-text-muted mt-0.5">{service.name}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 mt-3 text-sm">
              <div className="inline-flex items-center gap-1.5 font-bold text-text-primary bg-bg-secondary/70 border border-border-default px-3 py-1.5 rounded-xl">
                <Users className="w-4 h-4 text-brand-600 flex-shrink-0" />
                <span className="text-base text-text-primary font-black tracking-tight">{totalWaiting}</span>
                <span className="text-xs text-text-muted font-semibold">
                  {totalWaiting === 1 ? 'person waiting' : 'people waiting'}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 font-bold text-text-muted bg-bg-secondary/70 border border-border-default px-3 py-1.5 rounded-xl">
                <Clock className="w-4 h-4 text-brand-600 flex-shrink-0" />
                <span className="text-xs text-text-muted font-semibold">across {eligibleCounters.length} active counters</span>
              </div>
            </div>
          </div>
        </div>

        {/* Counter Selection Section */}
        <section className="bg-white border border-border-default rounded-3xl p-6 shadow-soft">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-text-primary mb-1">Choose Your Counter</h2>
            <p className="text-xs text-text-muted">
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
        <div className="bg-white border border-border-default rounded-3xl p-6 shadow-soft relative overflow-hidden">
          <div className="absolute top-0 right-0 w-40 h-40 bg-brand-100/60 rounded-full blur-2xl pointer-events-none" />

          <div className="relative">
            <div className="text-center mb-7">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-50 border border-brand-200 text-brand-700 text-xs font-semibold mb-4">
                <Sparkles className="w-3.5 h-3.5" /> Free Instant Digital Token
              </div>
              <h1 className="text-2xl font-black text-text-primary mb-1">Get Your Ticket</h1>
              <p className="text-xs text-text-muted">
                No app required. Enter your details to join the virtual queue.
              </p>
            </div>

            {/* Error Banner */}
            {error && (
              <div className="p-3.5 rounded-2xl bg-danger/10 border border-danger/20 text-danger flex items-start gap-2.5 mb-5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {/* Pre-fill notice for logged-in users */}
            {user && (
              <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-600 flex items-center gap-2 mb-5">
                <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                <span>
                  Joining as <strong className="text-text-primary">{user.name}</strong> — details pre-filled from your account.
                </span>
              </div>
            )}

            {/* Selected counter summary */}
            {selectedCounter && (
              <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-600 flex items-center gap-2 mb-5">
                <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                <span>
                  Selected counter: <strong className="text-text-primary">{selectedCounter.name || selectedCounter.counterNumber}</strong>
                  {selectedCounter.category ? <> · {selectedCounter.category}</> : null}
                </span>
              </div>
            )}

            <form onSubmit={handleJoinQueue} className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">
                  Full Name <span className="text-brand-600">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-600" />
                  <input
                    type="text"
                    placeholder="e.g. Rahul Sharma"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                    className="w-full bg-white border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Phone */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">
                  Phone Number
                  <span className="text-text-muted font-normal ml-1">(for SMS alerts)</span>
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-600" />
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-white border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1.5">
                  Email Address
                  <span className="text-text-muted font-normal ml-1">(optional)</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-600" />
                  <input
                    type="email"
                    placeholder="you@email.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full bg-white border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100 rounded-xl pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={submitting || !customerName.trim()}
                className={`w-full py-3.5 rounded-2xl text-text-primary text-xs font-bold flex items-center justify-center gap-2.5 shadow-lg transition-all duration-200 mt-2 ${submitting || !customerName.trim()
                  ? 'bg-bg-secondary border border-border-default text-text-muted cursor-not-allowed'
                  : 'bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold flex items-center justify-center gap-2.5 shadow-soft transition'}
                }`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Issuing Ticket&hellip;</span>
                  </>
                ) : (
                  <>
                    <Ticket className="w-5 h-5" />
                    <span>Issue Digital Ticket</span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Trust Badges */}
        <div className="grid grid-cols-3 gap-3 text-center">
          {[
            { icon: Zap, label: 'Instant Token', sub: 'No wait for ticket' },
            { icon: ShieldCheck, label: 'Secure & Private', sub: 'Data protected' },
            { icon: CheckCircle2, label: 'Free Forever', sub: 'No account needed' },
          ].map(({ icon: Icon, label, sub }) => (
            <div key={label} className="bg-white border border-border-default rounded-2xl p-3 shadow-soft">
              <Icon className="w-4 h-4 text-brand-600 mx-auto mb-1" />
              <p className="text-[10px] font-bold text-text-primary">{label}</p>
              <p className="text-[10px] text-text-muted mt-0.5">{sub}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-border-default bg-white py-4 text-center text-[11px] text-text-muted">
        QueueLess Platform &copy; 2026
      </footer>
    </div>
  );
}