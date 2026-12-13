import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Building2,
  ChevronRight,
  LayoutDashboard,
  LineChart,
  MapPin,
  Menu,
  MonitorSmartphone,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Stethoscope,
  Landmark,
  GraduationCap,
  Briefcase,
  Store,
  Wrench,
  BellRing,
  Settings2,
  UserCheck,
  BarChart3,
  TimerReset,
  Zap,
} from 'lucide-react';

const NAV = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Solutions', href: '#solutions' },
  { label: 'About', href: '#about' },
];

const featureCards = [
  { icon: Radio, title: 'Live Queue Tracking', desc: 'Customers see their token, current position, and estimated wait in real time.', tone: 'bg-indigo-50 text-indigo-600' },
  { icon: TicketIcon, title: 'Digital Tokens', desc: 'Issue a clear digital token so people can wait comfortably instead of standing in line.', tone: 'bg-blue-50 text-blue-600' },
  { icon: Zap, title: 'Real-Time Updates', desc: 'Socket-powered updates keep customers and staff in sync as the queue moves.', tone: 'bg-violet-50 text-violet-600' },
  { icon: TimerReset, title: 'Smart Wait Estimates', desc: 'Estimates use people ahead and service duration to set honest expectations.', tone: 'bg-emerald-50 text-emerald-600' },
  { icon: Settings2, title: 'Counter Management', desc: 'Configure counters independently with capacity, duration, and availability controls.', tone: 'bg-amber-50 text-amber-600' },
  { icon: UserCheck, title: 'Staff Management', desc: 'Assign staff to counters with secure credentials and scoped access.', tone: 'bg-cyan-50 text-cyan-600' },
  { icon: CalendarClock, title: 'Appointment Management', desc: 'Handle scheduled appointments alongside walk-ins in one workflow.', tone: 'bg-rose-50 text-rose-600' },
  { icon: Users, title: 'Live Viewer Count', desc: 'Show how many people are viewing a counter page right now (page viewers, not physical presence).', tone: 'bg-slate-100 text-slate-700' },
  { icon: BarChart3, title: 'Queue Analytics', desc: 'Monitor activity, service flow, and operational performance with clear reporting.', tone: 'bg-indigo-50 text-indigo-600' },
  { icon: ShieldCheck, title: 'Availability Control', desc: 'Activate or pause counters so customers can only join services that are actually open.', tone: 'bg-green-50 text-green-600' },
];

function TicketIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2" /><path d="M13 17v2" /><path d="M13 11v2" />
    </svg>
  );
}

function useCounter(target, duration = 1200) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let start = null;
    let raf;
    const step = (ts) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / duration, 1);
      setValue(Math.floor(p * target));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

function QueuePreview() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => (v + 1) % 4), 2600);
    return () => clearInterval(t);
  }, []);
  const current = ['A-103', 'A-104', 'A-105', 'A-106'][tick];
  const next = ['A-104', 'A-105', 'A-106', 'A-107'][tick];
  const waiting = [4, 3, 5, 4][tick];
  const viewers = [11, 12, 10, 13][tick];
  const eta = [20, 15, 25, 20][tick];

  return (
    <div className="relative">
      <div className="absolute -inset-4 bg-gradient-to-tr from-indigo-200/50 via-white to-blue-100/60 rounded-[2rem] blur-2xl" />
      <div className="relative bg-white border border-border-default rounded-3xl shadow-elevated overflow-hidden">
        <div className="px-5 py-4 border-b border-border-default flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">C</div>
            <div>
              <p className="text-sm font-bold text-text-primary">CityCare Diagnostics</p>
              <p className="text-[11px] text-text-muted">General Consultation · Illustrative preview</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
          </span>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-border-default bg-bg-primary p-4">
              <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wide">Now serving</p>
              <p className="text-3xl font-black text-text-primary mt-1 font-mono">{current}</p>
              <p className="text-xs text-emerald-700 mt-2 font-medium">Counter 1 · In service</p>
            </div>
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
              <p className="text-[11px] font-semibold text-indigo-600 uppercase tracking-wide">Your token</p>
              <p className="text-3xl font-black text-indigo-700 mt-1 font-mono">A-107</p>
              <p className="text-xs text-text-muted mt-2">Next: <span className="font-semibold text-text-primary font-mono">{next}</span></p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: 'Waiting', value: String(waiting) },
              { label: 'Viewing now', value: String(viewers) },
              { label: 'Est. wait', value: `${eta} min` },
              { label: 'Avg service', value: '5 min' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white border border-border-default px-2.5 py-3 text-center">
                <p className="text-base font-bold text-text-primary">{s.value}</p>
                <p className="text-[10px] text-text-muted font-medium mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-border-default p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-text-primary">Queue activity</p>
              <p className="text-[11px] text-text-muted">Updates as staff serves customers</p>
            </div>
            <div className="space-y-2">
              {[
                { token: current, name: 'Now serving', state: 'In service', color: 'bg-emerald-500' },
                { token: next, name: 'Next in line', state: 'Ready', color: 'bg-indigo-500' },
                { token: 'A-107', name: 'You', state: `${waiting} ahead`, color: 'bg-amber-400' },
              ].map((r) => (
                <div key={`${r.token}-${r.name}`} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-2 h-2 rounded-full ${r.color}`} />
                    <span className="font-mono font-semibold text-text-primary">{r.token}</span>
                    <span className="text-text-muted text-xs">{r.name}</span>
                  </div>
                  <span className="text-xs text-text-secondary">{r.state}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const trustOrgs = useCounter(3);
  const trustCounters = useCounter(12);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollTo = (href) => {
    setMobileOpen(false);
    const el = document.querySelector(href);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-text-primary">
      {/* NAVBAR */}
      <header className={`sticky top-0 z-50 transition-all duration-300 ${scrolled ? 'bg-white/82 backdrop-blur-2xl border-b border-slate-200/70 shadow-[0_8px_30px_-18px_rgba(15,23,42,0.25)]' : 'bg-white/40 backdrop-blur-md border-b border-transparent'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-[72px] flex items-center justify-between gap-4">
            <a href="#home" onClick={(e) => { e.preventDefault(); scrollTo('#home'); }} className="flex items-center gap-3 group">
              <div className="relative">
                <div className="absolute inset-0 rounded-2xl bg-indigo-500/30 blur-md opacity-70 group-hover:opacity-100 transition" />
                <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-500 to-blue-500 text-white flex items-center justify-center font-black shadow-lg shadow-indigo-500/25 ring-1 ring-white/40">Q</div>
              </div>
              <div className="leading-none">
                <span className="block text-[1.15rem] font-extrabold tracking-tight text-slate-900">QueueLess</span>
                <span className="hidden sm:block text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-400 mt-1">Smart Queue Platform</span>
              </div>
            </a>

            <nav className="hidden md:flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/70 px-2 py-1.5 shadow-sm">
              {NAV.map((n) => (
                <button
                  key={n.href}
                  onClick={() => scrollTo(n.href)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100 transition-all"
                >
                  {n.label}
                </button>
              ))}
            </nav>

            <div className="hidden md:flex items-center gap-2">
              <Link to="/login" className="px-4 py-2.5 text-sm font-semibold text-slate-700 hover:text-indigo-600 transition-colors">
                Log in
              </Link>
              <Link to="/register" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-semibold shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/35 hover:-translate-y-0.5 transition-all">
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <button className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white/90 text-slate-700 shadow-sm" onClick={() => setMobileOpen((v) => !v)} aria-label="Toggle menu">
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200/80 bg-white/95 backdrop-blur-xl px-4 py-4 shadow-lg">
            <div className="space-y-1">
              {NAV.map((n) => (
                <button key={n.href} onClick={() => scrollTo(n.href)} className="block w-full text-left px-4 py-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-indigo-600 transition">
                  {n.label}
                </button>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-2">
              <Link to="/login" className="text-center px-4 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">Log in</Link>
              <Link to="/register" className="text-center px-4 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-semibold shadow-md shadow-indigo-500/20">Get Started</Link>
            </div>
          </div>
        )}
      </header>

      {/* HERO */}
      <section id="home" className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_20%_0%,rgba(99,102,241,0.16),transparent_60%),radial-gradient(40%_40%_at_90%_10%,rgba(59,130,246,0.12),transparent_60%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10 lg:pt-24 lg:pb-20">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold tracking-wide">
                <Sparkles className="w-3.5 h-3.5" /> SMART DIGITAL QUEUE MANAGEMENT
              </span>
              <h1 className="mt-6 text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-[#172033] leading-[1.05]">
                Your Time Matters.
                <span className="block text-indigo-600">Waiting Shouldn't.</span>
              </h1>
              <p className="mt-6 text-lg text-text-secondary max-w-xl leading-relaxed">
                Transform the way your organization serves people. Manage digital queues, appointments, and live service operations through one intelligent platform.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/register" className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-indigo-600 text-white font-semibold shadow-lg shadow-indigo-500/25 hover:bg-indigo-700 transition">
                  Get Started <ArrowRight className="w-4 h-4" />
                </Link>
                <button onClick={() => scrollTo('#features')} className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-border-default text-text-primary font-semibold hover:bg-bg-secondary transition">
                  Explore Features
                </button>
              </div>
              <div className="mt-10 grid sm:grid-cols-3 gap-4">
                {[
                  { icon: Radio, title: 'Real-Time Queue Tracking', desc: 'Live position and token updates.' },
                  { icon: CalendarClock, title: 'Smart Appointments', desc: 'Bookings and walk-ins together.' },
                  { icon: LayoutDashboard, title: 'Intelligent Operations', desc: 'One workspace for every counter.' },
                ].map((v) => (
                  <div key={v.title} className="flex gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white border border-border-default flex items-center justify-center text-indigo-600 shrink-0 shadow-sm">
                      <v.icon className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-text-primary">{v.title}</p>
                      <p className="text-xs text-text-muted mt-0.5">{v.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="lg:pl-4">
              <QueuePreview />
              <p className="text-[11px] text-text-muted mt-3 text-center">* Preview uses illustrative sample data to demonstrate the product experience.</p>
            </div>
          </div>
        </div>
      </section>

      {/* PROBLEM */}
      <section className="py-20 bg-white border-y border-border-default">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">The problem</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">Traditional queues were never designed for today.</h2>
            <p className="mt-4 text-text-secondary text-lg">Physical lines create uncertainty for customers and chaos for staff. QueueLess replaces guesswork with visibility.</p>
          </div>
          <div className="mt-12 grid lg:grid-cols-2 gap-6">
            <div className="rounded-3xl border border-rose-100 bg-rose-50/40 p-6">
              <p className="text-sm font-bold text-rose-700 mb-4">Traditional system</p>
              <div className="space-y-3">
                {['Long physical waiting lines', 'Uncertain waiting times', 'No visibility into queue progress', 'Manual queue management', 'Poor coordination between customers and staff', 'Appointments and walk-ins handled separately'].map((t) => (
                  <div key={t} className="flex items-start gap-3 text-sm text-text-secondary">
                    <span className="mt-0.5 w-5 h-5 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-xs font-bold shrink-0">?</span>
                    <span>{t}</span>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-rose-700">
                <span className="px-3 py-1.5 rounded-full bg-white border border-rose-100">Physical Queue</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-rose-100">Manual Management</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-rose-100">Uncertainty</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-rose-100">Waiting</span>
              </div>
            </div>
            <div className="rounded-3xl border border-emerald-100 bg-emerald-50/40 p-6">
              <p className="text-sm font-bold text-emerald-700 mb-4">With QueueLess</p>
              <div className="space-y-3">
                {['Digital tokens from any device', 'Clear estimated waiting times', 'Live position and queue progress', 'Staff-controlled service flow', 'Connected customer and staff experience', 'Walk-ins and appointments in one platform'].map((t) => (
                  <div key={t} className="flex items-start gap-3 text-sm text-text-secondary">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{t}</span>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700">
                <span className="px-3 py-1.5 rounded-full bg-white border border-emerald-100">Digital Queue</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-emerald-100">Real-Time Tracking</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-emerald-100">Smart Management</span>
                <ChevronRight className="w-4 h-4" />
                <span className="px-3 py-1.5 rounded-full bg-white border border-emerald-100">Better Experience</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTRODUCING */}
      <section id="about" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Introducing QueueLess</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">One platform. Complete queue visibility.</h2>
            <p className="mt-4 text-text-secondary text-lg">QueueLess connects customers, counter staff, and organization administrators in a single real-time service system.</p>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {[
              { icon: Users, title: 'Customers', color: 'text-indigo-600 bg-indigo-50', items: ['Discover organizations', 'Explore available counters', 'Join queues digitally', 'Book appointments', 'Track tokens live', 'See estimated wait times', 'Receive updates'] },
              { icon: MonitorSmartphone, title: 'Counter Staff', color: 'text-emerald-600 bg-emerald-50', items: ['Secure staff login', 'View assigned counter', 'Call next customer', 'Start and complete service', 'Skip or mark no-show', 'Monitor queue stats', 'Manage counter availability'] },
              { icon: Building2, title: 'Organization Admin', color: 'text-violet-600 bg-violet-50', items: ['Create counters', 'Assign staff credentials', 'Configure queue settings', 'Manage availability', 'Monitor operations', 'View analytics'] },
            ].map((card) => (
              <div key={card.title} className="bg-white border border-border-default rounded-3xl p-6 shadow-sm hover:shadow-elevated transition-shadow">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${card.color}`}>
                  <card.icon className="w-6 h-6" />
                </div>
                <h3 className="mt-4 text-xl font-bold text-text-primary">{card.title}</h3>
                <ul className="mt-4 space-y-2.5">
                  {card.items.map((it) => (
                    <li key={it} className="flex items-start gap-2.5 text-sm text-text-secondary">
                      <CheckCircle2 className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-20 bg-white border-y border-border-default">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Core features</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">Everything you need to run a smarter queue.</h2>
            <p className="mt-4 text-text-secondary text-lg">Built for real service operations ? from the moment a customer joins to the moment they're served.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {featureCards.map((f) => (
              <div key={f.title} className="group rounded-2xl border border-border-default bg-[#FBFCFE] p-5 hover:bg-white hover:shadow-elevated hover:-translate-y-0.5 transition-all">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${f.tone}`}>
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="mt-4 font-bold text-text-primary text-sm leading-snug">{f.title}</h3>
                <p className="mt-2 text-xs text-text-muted leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-text-muted">* "Viewing now" counts people currently viewing the relevant page ? not people physically present at the location.</p>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">How it works</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">From discovery to service. Without the physical queue.</h2>
          </div>
          <div className="mt-12 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
            {[
              { n: '01', title: 'Discover', desc: 'Find an organization.' },
              { n: '02', title: 'Select counter', desc: 'Choose an available counter.' },
              { n: '03', title: 'Check status', desc: 'See live queue conditions.' },
              { n: '04', title: 'Join or book', desc: 'Get a token or appointment.' },
              { n: '05', title: 'Get token', desc: 'Receive your digital ticket.' },
              { n: '06', title: 'Track live', desc: 'Watch position and ETA.' },
              { n: '07', title: 'Get notified', desc: 'Know when you are called.' },
              { n: '08', title: 'Get served', desc: 'Reach the counter on time.' },
            ].map((step, i) => (
              <div key={step.n} className="relative">
                <div className="bg-white border border-border-default rounded-2xl p-4 h-full shadow-sm">
                  <span className="text-xs font-black text-indigo-600">{step.n}</span>
                  <p className="mt-2 font-bold text-sm text-text-primary">{step.title}</p>
                  <p className="mt-1 text-xs text-text-muted leading-relaxed">{step.desc}</p>
                </div>
                {i < 7 && <div className="hidden lg:block absolute top-1/2 -right-2 w-4 h-px bg-indigo-200" />}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* LIVE QUEUE EXPERIENCE */}
      <section className="py-20 bg-[#111827] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <p className="text-sm font-bold text-indigo-300 tracking-wide uppercase">Live queue experience</p>
              <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight">Always know what's happening.</h2>
              <p className="mt-4 text-slate-300 text-lg leading-relaxed">Queue information updates as staff calls, serves, skips, or completes tokens ? so customers and teams see the same truth.</p>
              <div className="mt-8 space-y-4">
                {[
                  { icon: Radio, text: 'Live position, token status, and queue movement.' },
                  { icon: Clock3, text: 'Estimated wait based on people ahead and service duration.' },
                  { icon: BellRing, text: 'Clear "called" state when it is time to proceed.' },
                ].map((b) => (
                  <div key={b.text} className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center text-indigo-300 shrink-0">
                      <b.icon className="w-5 h-5" />
                    </div>
                    <p className="text-sm text-slate-200 pt-2">{b.text}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-3xl p-5 text-text-primary shadow-2xl">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <p className="text-xs font-semibold text-text-muted uppercase tracking-wide">Organization</p>
                  <p className="font-bold text-text-primary">CityCare Diagnostics</p>
                  <p className="text-xs text-text-muted">Counter: General Consultation ? <span className="text-emerald-600 font-semibold">Available</span></p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">Illustrative</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Currently serving', value: 'A-103' },
                  { label: 'Your token', value: 'A-107' },
                  { label: 'Position', value: '4' },
                  { label: 'People waiting', value: '4' },
                  { label: 'Viewing now', value: '11' },
                  { label: 'Estimated wait', value: '20 min' },
                ].map((x) => (
                  <div key={x.label} className="rounded-2xl bg-bg-primary border border-border-default p-4">
                    <p className="text-[11px] text-text-muted font-semibold uppercase tracking-wide">{x.label}</p>
                    <p className="mt-1 text-2xl font-black text-text-primary">{x.value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 p-3 rounded-xl bg-indigo-50 border border-indigo-100 text-sm text-indigo-800">
                <span className="font-semibold">Live:</span> queue information updates as staff performs operational actions.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STAFF EXPERIENCE */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <div className="order-2 lg:order-1 bg-white border border-border-default rounded-3xl shadow-elevated p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-xs text-text-muted font-semibold uppercase tracking-wide">Staff console ? illustrative</p>
                  <p className="font-bold text-text-primary">General Consultation Counter</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-200">Active</span>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="rounded-xl bg-bg-primary border border-border-default p-3 text-center"><p className="text-[11px] text-text-muted">Current</p><p className="text-xl font-black font-mono">A-103</p></div>
                <div className="rounded-xl bg-bg-primary border border-border-default p-3 text-center"><p className="text-[11px] text-text-muted">Waiting</p><p className="text-xl font-black">4</p></div>
                <div className="rounded-xl bg-bg-primary border border-border-default p-3 text-center"><p className="text-[11px] text-text-muted">Served today</p><p className="text-xl font-black">18</p></div>
              </div>
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 mb-4 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-xs text-indigo-600 font-semibold">Next customer</p>
                  <p className="text-2xl font-black font-mono text-indigo-700">A-104</p>
                  <p className="text-xs text-text-muted">Walk-in ? waiting 6 min</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <span className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold">Call Next</span>
                  <span className="px-3 py-2 rounded-lg bg-white border border-border-default text-xs font-semibold">Start</span>
                  <span className="px-3 py-2 rounded-lg bg-white border border-border-default text-xs font-semibold">Complete</span>
                </div>
              </div>
              <div className="space-y-2">
                {[['A-104','Waiting'],['A-105','Waiting'],['A-106','Waiting'],['A-107','Waiting']].map(([t,st]) => (
                  <div key={t} className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-border-default text-sm">
                    <span className="font-mono font-semibold">{t}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-text-muted">{st}</span>
                      <span className="text-[11px] px-2 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-100">Skip</span>
                      <span className="text-[11px] px-2 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-100">No-show</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Staff experience</p>
              <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">Give staff the tools to serve better.</h2>
              <p className="mt-4 text-text-secondary text-lg">A focused console for the real work at the counter ? no clutter, just clear actions.</p>
              <div className="mt-6 grid sm:grid-cols-2 gap-3">
                {['Assigned counter view', 'Call next customer', 'Start / complete service', 'Skip & no-show handling', 'Waiting list visibility', 'Daily served count & avg duration'].map((t) => (
                  <div key={t} className="flex items-center gap-2.5 text-sm text-text-secondary">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />{t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ORG MANAGEMENT */}
      <section className="py-20 bg-white border-y border-border-default">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Organization management</p>
              <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">Simple management. Powerful control.</h2>
              <p className="mt-4 text-text-secondary text-lg">Set up counters as the primary operational unit ? each with its own staff, capacity, and service rules.</p>
              <div className="mt-6 space-y-3">
                {[
                  'Create multiple counters with categories and descriptions',
                  'Assign counter staff with secure credentials',
                  'Configure max capacity, average duration, and min wait time',
                  'Control walk-in/online booking and availability',
                  'Monitor queue performance from one workspace',
                ].map((t) => (
                  <div key={t} className="flex items-start gap-3 text-sm text-text-secondary">
                    <div className="w-6 h-6 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5"><CheckCircle2 className="w-4 h-4" /></div>
                    <span>{t}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { name: 'General Consultation', cat: 'Healthcare', waiting: 4, cap: 30, avg: '5 min', status: 'Active' },
                { name: 'Billing Desk', cat: 'Finance', waiting: 2, cap: 20, avg: '3 min', status: 'Active' },
                { name: 'Reports Counter', cat: 'Support', waiting: 0, cap: 15, avg: '4 min', status: 'Paused' },
                { name: 'New Registrations', cat: 'Front Desk', waiting: 6, cap: 25, avg: '6 min', status: 'Active' },
              ].map((c) => (
                <div key={c.name} className="bg-[#FBFCFE] border border-border-default rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-text-primary">{c.name}</p>
                      <p className="text-[11px] text-text-muted">{c.cat}</p>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${c.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{c.status}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div><p className="text-sm font-bold text-text-primary">{c.waiting}</p><p className="text-[10px] text-text-muted">Waiting</p></div>
                    <div><p className="text-sm font-bold text-text-primary">{c.cap}</p><p className="text-[10px] text-text-muted">Capacity</p></div>
                    <div><p className="text-sm font-bold text-text-primary">{c.avg}</p><p className="text-[10px] text-text-muted">Avg time</p></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* INTELLIGENCE */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Intelligence layer</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">Turning queue data into smarter decisions.</h2>
            <p className="mt-4 text-text-secondary text-lg">QueueLess captures real operational signals today and is designed to grow into deeper decision support.</p>
          </div>
          <div className="mt-10 grid md:grid-cols-2 gap-6">
            <div className="rounded-3xl bg-white border border-border-default p-6">
              <p className="text-sm font-bold text-text-primary mb-4 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500" />Available now</p>
              <div className="space-y-3">
                {['Live queue position and status tracking', 'Estimated waiting time from queue load and service duration', 'Counter-level operational visibility', 'Service and queue activity history'].map((t) => (
                  <div key={t} className="flex items-start gap-2.5 text-sm text-text-secondary"><CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />{t}</div>
                ))}
              </div>
            </div>
            <div className="rounded-3xl bg-indigo-50/50 border border-indigo-100 p-6">
              <p className="text-sm font-bold text-text-primary mb-4 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-indigo-500" />Planned / AI-ready enhancements</p>
              <div className="space-y-3">
                {['Demand forecasting and peak-hour identification', 'Smarter wait-time prediction models', 'Service-duration analysis by counter', 'Operational recommendations and staffing optimization'].map((t) => (
                  <div key={t} className="flex items-start gap-2.5 text-sm text-text-secondary"><Sparkles className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />{t}</div>
                ))}
              </div>
              <p className="mt-5 text-xs text-text-muted">QueueLess is built to support these capabilities; claims above reflect roadmap direction, not a custom-trained AI model.</p>
            </div>
          </div>
        </div>
      </section>

      {/* INDUSTRIES */}
      <section id="solutions" className="py-20 bg-white border-y border-border-default">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Industry solutions</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">One platform. Endless possibilities.</h2>
            <p className="mt-4 text-text-secondary text-lg">Designed for any organization where people wait for service.</p>
          </div>
          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Stethoscope, name: 'Healthcare', desc: 'Patient consultations, diagnostics, and appointment flow.', color: 'bg-emerald-50 text-emerald-600' },
              { icon: Landmark, name: 'Banking', desc: 'Account services, cash counters, and customer support desks.', color: 'bg-blue-50 text-blue-600' },
              { icon: GraduationCap, name: 'Education', desc: 'Admissions, student services, and administrative offices.', color: 'bg-amber-50 text-amber-600' },
              { icon: Briefcase, name: 'Government', desc: 'Public service counters, certificates, and registrations.', color: 'bg-violet-50 text-violet-600' },
              { icon: Store, name: 'Retail', desc: 'Billing counters, service desks, and product assistance.', color: 'bg-rose-50 text-rose-600' },
              { icon: Wrench, name: 'Service Centers', desc: 'Repairs, maintenance intake, and consultation queues.', color: 'bg-cyan-50 text-cyan-600' },
            ].map((ind) => (
              <div key={ind.name} className="rounded-2xl border border-border-default bg-[#FBFCFE] p-6 hover:shadow-elevated transition-shadow">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${ind.color}`}><ind.icon className="w-6 h-6" /></div>
                <h3 className="mt-4 font-bold text-text-primary">{ind.name}</h3>
                <p className="mt-2 text-sm text-text-muted leading-relaxed">{ind.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section className="py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-sm font-bold text-indigo-600 tracking-wide uppercase">Why QueueLess</p>
            <h2 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight text-[#172033]">More than a digital token system.</h2>
          </div>
          <div className="mt-10 overflow-x-auto rounded-3xl border border-border-default bg-white shadow-sm">
            <div className="min-w-[640px]">
            <div className="grid grid-cols-3 bg-slate-50 border-b border-border-default text-sm font-bold text-text-primary">
              <div className="p-4 sm:p-5">Capability</div>
              <div className="p-4 sm:p-5 border-l border-border-default text-text-muted">Traditional queues</div>
              <div className="p-4 sm:p-5 border-l border-border-default text-indigo-700">QueueLess</div>
            </div>
            {[
              ['Physical waiting', 'Required in line', 'Wait anywhere with a digital token'],
              ['Queue visibility', 'Little to none', 'Live token and position tracking'],
              ['Waiting-time estimate', 'Guesswork', 'ETA based on queue & service duration'],
              ['Staff-controlled flow', 'Manual shouting/lists', 'Call, start, complete, skip, no-show'],
              ['Live customer updates', 'Not available', 'Real-time status updates'],
              ['Appointment support', 'Often separate', 'Appointments alongside walk-ins'],
              ['Counter availability', 'Unclear', 'Visible availability controls'],
              ['Operational analytics', 'Manual or missing', 'Built-in activity and queue insights'],
            ].map((row) => (
              <div key={row[0]} className="grid grid-cols-3 border-b border-border-default last:border-b-0 text-sm">
                <div className="p-4 sm:p-5 font-medium text-text-primary">{row[0]}</div>
                <div className="p-4 sm:p-5 border-l border-border-default text-text-muted">{row[1]}</div>
                <div className="p-4 sm:p-5 border-l border-border-default text-text-secondary font-medium">{row[2]}</div>
              </div>
            ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto rounded-[2rem] bg-gradient-to-br from-indigo-600 via-indigo-600 to-blue-600 text-white p-10 sm:p-14 text-center shadow-2xl shadow-indigo-500/25 relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_35%)]" />
          <div className="relative">
            <p className="text-sm font-bold tracking-wide uppercase text-indigo-100">Ready when you are</p>
            <h2 className="mt-3 text-3xl sm:text-5xl font-black tracking-tight">Ready to make waiting a thing of the past?</h2>
            <p className="mt-4 text-indigo-100 text-lg max-w-2xl mx-auto">Bring your customers, staff, and service operations together with QueueLess.</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link to="/register" className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white text-indigo-700 font-semibold hover:bg-indigo-50 transition">
                Get Started <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/directory" className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-indigo-500/30 border border-white/20 text-white font-semibold hover:bg-indigo-500/40 transition">
                Explore the Platform
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-border-default bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid md:grid-cols-4 gap-8">
            <div className="md:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center font-black">Q</div>
                <span className="text-lg font-extrabold tracking-tight text-text-primary">QueueLess</span>
              </div>
              <p className="mt-4 text-sm text-text-muted max-w-sm leading-relaxed">A smart digital queue and appointment management platform that helps organizations serve people with clarity and speed.</p>
              <p className="mt-4 text-sm font-medium text-indigo-600">Wait Less. Know More. Serve Smarter.</p>
            </div>
            <div>
              <p className="text-sm font-bold text-text-primary mb-3">Product</p>
              <div className="space-y-2 text-sm text-text-muted">
                <button onClick={() => scrollTo('#features')} className="block hover:text-text-primary">Features</button>
                <button onClick={() => scrollTo('#how-it-works')} className="block hover:text-text-primary">How It Works</button>
                <button onClick={() => scrollTo('#solutions')} className="block hover:text-text-primary">Solutions</button>
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-text-primary mb-3">Account</p>
              <div className="space-y-2 text-sm text-text-muted">
                <Link to="/login" className="block hover:text-text-primary">Log in</Link>
                <Link to="/register" className="block hover:text-text-primary">Get Started</Link>
                <Link to="/directory" className="block hover:text-text-primary">Explore Organizations</Link>
              </div>
            </div>
          </div>
          <div className="mt-10 pt-6 border-t border-border-default flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
            <p>? {new Date().getFullYear()} QueueLess. All rights reserved.</p>
            <p>Built for smarter service operations.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
