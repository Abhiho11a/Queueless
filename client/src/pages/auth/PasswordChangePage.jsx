import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function PasswordChangePage() {
  const { changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setStatus('changing');
    setError('');

    if (!currentPassword) {
      setStatus('error');
      setError('Current password is required.');
      return;
    }
    if (!newPassword || newPassword.length < 8) {
      setStatus('error');
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus('error');
      setError('Passwords do not match.');
      return;
    }

    try {
      const data = await changePassword({ currentPassword, newPassword });
      // Full navigation avoids a race where ProtectedRoute sees stale mustChangePassword state.
      const role = data?.user?.role;
      const target = role === 'SUPER_ADMIN'
        ? '/super-admin/dashboard'
        : role === 'STAFF'
          ? '/staff/dashboard'
          : role === 'CUSTOMER'
            ? '/directory'
            : '/workspace';
      window.location.replace(target);
    } catch (err) {
      setStatus('error');
      setError(err?.message || 'Could not change password.');
    }
  };

  if (status === 'changing') {
    return (
      <div className="bg-bg-card border-border-default rounded-2xl p-8 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto mb-3" />
        <p className="text-sm text-text-secondary">Changing your password...</p>
      </div>
    );
  }

  return (
    <div className="bg-bg-card border-border-default rounded-2xl p-8">
      <h2 className="text-2xl font-bold text-text-primary">Change your password</h2>
      <p className="text-sm text-text-secondary mt-1 mb-6">
        Your account requires a password change before accessing the organization workspace.
      </p>

      {status === 'error' && (
        <div className="mb-4 flex items-start gap-3 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-text-secondary mb-1.5">Current password</label>
          <div className="relative">
            <input
              type={showCurrent ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="w-full pr-10 px-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-secondary transition"
              aria-label={showCurrent ? 'Hide password' : 'Show password'}
            >
              {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-text-secondary mb-1.5">New password</label>
          <div className="relative">
            <input
              type={showNew ? 'text' : 'password'}
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="w-full pr-10 px-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-secondary transition"
              aria-label={showNew ? 'Hide password' : 'Show password'}
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-text-secondary mb-1.5">Confirm new password</label>
          <div className="relative">
            <input
              type={showConfirm ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full pr-10 px-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary text-sm"
              placeholder="••••••••"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-secondary transition"
              aria-label={showConfirm ? 'Hide password' : 'Show password'}
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={status === 'changing'}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold text-sm transition"
        >
          {status === 'changing' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
          {status === 'changing' ? 'Changing password...' : 'Change password'}
        </button>
      </form>

      <Link to="/login" onClick={logout} className="mt-6 flex items-center justify-center gap-2 text-sm text-text-secondary hover:text-text-primary transition">
        <LogIn className="w-4 d-4" /> Sign out and return to login
      </Link>
    </div>
  );
}