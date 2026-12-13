import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { resolveWorkspaceKind, workspaceTargetPath } from '../../utils/workspaceResolver';
import { Mail, Lock, LogIn, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '', role: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const LOGIN_ROLES = [
    { value: '', label: 'Detect automatically' },
    { value: 'CUSTOMER', label: 'Customer' },
    { value: 'ORGANIZATION_ADMIN', label: 'Organization Admin' },
    { value: 'STAFF', label: 'Organization Staff' },
    { value: 'SUPER_ADMIN', label: 'Super Admin' },
  ];

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await login({ email: form.email, password: form.password, role: form.role });
      if (result.mustChangePassword) {
        window.location.replace('/auth/change-password');
        return;
      }
      const { kind, requiresSelection } = await resolveWorkspaceKind(result.user);
      const target = requiresSelection ? '/workspace' : workspaceTargetPath(kind);
      window.location.replace(target);
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-border-default rounded-2xl p-5 sm:p-8 shadow-soft">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-text-primary">Welcome back</h2>
        <p className="text-xs text-text-secondary mt-1">Sign in to your QueueLess account</p>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-3 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 text-sm">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-text-secondary mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
            <input
              id="login-email"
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
          <label htmlFor="login-password" className="block text-sm font-medium text-text-secondary mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={form.password}
              onChange={handleChange}
              placeholder="Enter your password"
              className="w-full pl-11 pr-12 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-secondary transition"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="login-role" className="block text-sm font-medium text-text-secondary mb-1.5">
            Login as
          </label>
          <select
            id="login-role"
            name="role"
            value={form.role}
            onChange={handleChange}
            className="w-full pl-4 pr-10 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:border-brand-500/50 focus:border-brand-500 transition appearance-none cursor-pointer"
          >
            {LOGIN_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm shadow-lg shadow-brand-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <LogIn className="w-4 h-4" />
          )}
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-text-secondary">
        Don&apos;t have an account?{' '}
        <Link to="/register" className="text-brand-600 hover:text-brand-600 font-medium transition">
          Create one
        </Link>
      </p>
    </div>
  );
}