import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Mail, Lock, User, Phone, UserPlus, Loader2, AlertCircle, Eye, EyeOff, CheckCircle2 } from 'lucide-react';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await register({
        name: form.name,
        email: form.email,
        password: form.password,
        phone: form.phone || undefined,
      });
      navigate('/directory', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const pwChecks = [
    { label: 'At least 6 characters', met: form.password.length >= 6 },
    { label: 'Passwords match', met: form.password.length > 0 && form.password === form.confirmPassword },
  ];

  return (
    <div className="bg-bg-card border-border-default rounded-2xl p-8 backdrop-blur-sm shadow-md">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-text-primary">Create your account</h2>
        <p className="text-xs text-text-secondary mt-1">Join QueueLess and skip the physical lines</p>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-3 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 text-sm">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="register-name" className="block text-sm font-medium text-text-secondary mb-1.5">
            Full name
          </label>
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-text-secondary" />
            <input
              id="register-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              value={form.name}
              onChange={handleChange}
              placeholder="John Doe"
              className="w-full pl-11 pr-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
          </div>
        </div>

        <div>
          <label htmlFor="register-email" className="block text-sm font-medium text-text-secondary mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-text-secondary" />
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={handleChange}
              placeholder="you@example.com"
              className="w-full pl-11 pr-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
          </div>
        </div>

        <div>
          <label htmlFor="register-phone" className="block text-sm font-medium text-text-secondary mb-1.5">
            Phone <span className="text-text-secondary font-normal">(optional)</span>
          </label>
          <div className="relative">
            <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-text-secondary" />
            <input
              id="register-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={handleChange}
              placeholder="+1 (555) 000-0000"
              className="w-full pl-11 pr-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
          </div>
        </div>

        <div>
          <label htmlFor="register-password" className="block text-sm font-medium text-text-secondary mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-text-secondary" />
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={form.password}
              onChange={handleChange}
              placeholder="Create a strong password"
              className="w-full pl-11 pr-12 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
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
          <label htmlFor="register-confirm-password" className="block text-sm font-medium text-text-secondary mb-1.5">
            Confirm password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-text-secondary" />
            <input
              id="register-confirm-password"
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={form.confirmPassword}
              onChange={handleChange}
              placeholder="Repeat your password"
              className="w-full pl-11 pr-4 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
          </div>
        </div>

        {form.password.length > 0 && (
          <div className="space-y-1.5">
            {pwChecks.map((check, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <CheckCircle2
                  className={check.met ? 'w-3.5 h-3.5 text-emerald-600' : 'w-3.5 h-3.5 text-text-secondary'}
                />
                <span className={check.met ? 'text-emerald-600' : 'text-text-secondary'}>
                  {check.label}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm shadow-lg shadow-brand-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed mt-2"
        >
          {loading ? (
            <Loader2 className="w-4.5 h-4.5 animate-spin" />
          ) : (
            <UserPlus className="w-4.5 h-4.5" />
          )}
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-text-secondary">
        Already have an account?{' '}
        <Link to="/login" className="text-brand-600 hover:text-brand-600 font-medium transition">
          Sign in
        </Link>
      </p>
    </div>
  );
}