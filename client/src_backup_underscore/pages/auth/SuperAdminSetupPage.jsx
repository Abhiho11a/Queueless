import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import api from '../../api/client';
import { ShieldCheck, KeyRound, Loader2, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';

export default function SuperAdminSetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const emailParam = searchParams.get('email') || '';
  const tokenParam = searchParams.get('token') || '';

  const [form, setForm] = useState({
    email: emailParam,
    token: tokenParam,
    name: '',
    password: '',
    confirm: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [state, setState] = useState('form');
  const [error, setError] = useState(null);

  useEffect(() => {
    setForm((p) => ({ ...p, email: emailParam, token: tokenParam }));
  }, [emailParam, tokenParam]);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setState('loading');
    try {
      await api.post('/auth/super-admin/activate', {
        email: form.email,
        token: form.token,
        name: form.name,
        password: form.password,
      });
      setState('success');
    } catch (err) {
      setState('error');
      setError(err.message || 'Activation failed. Please check your setup link.');
    }
  };

  if (state === 'success') {
    return (
      <div className="bg-bg-card border-border-default rounded-2xl p-8 backdrop-blur-sm shadow-md">
        <div className="text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <h2 className="text-2xl font-bold text-text-primary">Account activated!</h2>
          <p className="text-sm text-text-secondary mt-2">
            Your Super Admin account is ready. You can now sign in to the platform control plane.
          </p>
          <button
            onClick={() => navigate('/login')}
            className="mt-6 w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm shadow-lg shadow-brand-600/25 transition"
          >
            <ShieldCheck className="w-4.5 h-4.5" />
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bg-card border-border-default rounded-2xl p-8 backdrop-blur-sm shadow-md">
      <div className="mb-6 flex items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-brand-600/15 border-border-default flex items-center justify-center flex-shrink-0">
          <ShieldCheck className="w-5.5 h-5.5 text-brand-600" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-text-primary">Set up Super Admin</h2>
          <p className="text-sm text-text-secondary mt-1">
            Activate your platform administrator account using your one-time setup link.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-3 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 text-sm">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            Email address
          </label>
          <input
            name="email"
            type="email"
            required
            value={form.email}
            onChange={handleChange}
            readOnly
            className="w-full px-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition opacity-70 cursor-not-allowed"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            Setup token (pre-filled from link)
          </label>
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
            <input
              name="token"
              type="text"
              required
              value={form.token}
              onChange={handleChange}
              readOnly
              className="w-full pl-10 pr-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary font-mono focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition opacity-70 cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            Full name
          </label>
          <input
            name="name"
            type="text"
            placeholder="e.g. Jamie Rivera"
            value={form.name}
            onChange={handleChange}
            className="w-full px-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            New password
          </label>
          <div className="relative">
            <input
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              value={form.password}
              onChange={handleChange}
              placeholder="At least 8 characters"
              className="w-full px-4 pr-12 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-secondary transition"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            Confirm password
          </label>
          <div className="relative">
            <input
              name="confirm"
              type={showPassword ? 'text' : 'password'}
              required
              value={form.confirm}
              onChange={handleChange}
              placeholder="Re-enter your password"
              className="w-full px-4 pr-12 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={state === 'loading'}
          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm shadow-lg shadow-brand-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed mt-2"
        >
          {state === 'loading' ? (
            <Loader2 className="w-4.5 h-4.5 animate-spin" />
          ) : (
            <ShieldCheck className="w-4.5 h-4.5" />
          )}
          {state === 'loading' ? 'Activating...' : 'Activate Account'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-text-secondary">
        Already activated?{' '}
        <Link to="/login" className="text-brand-600 hover:text-brand-600 font-medium transition">
          Sign in
        </Link>
      </p>
    </div>
  );
}