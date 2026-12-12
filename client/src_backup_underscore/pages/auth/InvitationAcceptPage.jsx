import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Loader2, LogIn, Mail, User } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function InvitationAcceptPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, login, refreshAuth } = useAuth();
  const token = searchParams.get('token') || '';
  const invitationId = searchParams.get('invitation') || '';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setError('This invitation link is missing its acceptance token.');
    }
  }, [token]);

  const accept = async (event) => {
    event?.preventDefault?.();
    setStatus('accepting');
    setError('');

    try {
      let authenticatedUser = user;

      if (!authenticatedUser) {
        if (!email.trim() || !password) {
          throw new Error('Sign in with the invited email account to accept this invitation.');
        }
        try {
          const authResult = await login({ email: email.trim(), password });
          authenticatedUser = authResult.user;
        } catch (loginError) {
          if (!name.trim()) {
            throw new Error('This account does not exist yet. Enter your name and password to create the invited account.');
          }
          const result = await api.post('/invitations/accept', {
            token,
            registration: { name: name.trim(), password },
          });
          if (!result?.data?.user?._id) {
            throw new Error('The invited account could not be created.');
          }
          const authResult = await login({ email: email.trim(), password });
          authenticatedUser = authResult.user;
          await refreshAuth();
          navigate('/workspace', { replace: true });
          return;
        }
      }

      const result = await api.post('/invitations/accept', {
        token,
      });

      await refreshAuth();
      if (result?.data?.membership?.role === 'ORGANIZATION_OWNER') {
        navigate('/workspace', { replace: true });
      } else {
        navigate('/directory', { replace: true });
      }
    } catch (err) {
      setStatus('error');
      setError(err?.message || 'Could not accept this invitation.');
    }
  };

  if (status === 'accepting') {
    return (
      <div className="bg-bg-card border-border-default rounded-2xl p-8 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto mb-3" />
        <p className="text-sm text-text-secondary">Accepting your organization invitation...</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="bg-bg-card border-border-default rounded-2xl p-8">
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 text-sm">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
        <Link
          to="/login"
          className="mt-5 flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-sm font-medium border border-border-default transition"
        >
          <LogIn className="w-4 h-4" /> Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-bg-card border-border-default rounded-2xl p-8">
      <h2 className="text-2xl font-bold text-text-primary">Accept organization invitation</h2>
      <p className="text-sm text-text-secondary mt-1 mb-6">
        Sign in with the invited email address to activate your organization workspace.
      </p>

      {user ? (
        <button
          type="button"
          onClick={accept}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition"
        >
          <Mail className="w-4 h-4" /> Accept invitation
        </button>
      ) : (
        <form onSubmit={accept} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              Name <span className="text-text-secondary">(new accounts only)</span>
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full pl-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary text-sm"
              placeholder="Organization owner"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              Invited email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full pl-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary text-sm"
              placeholder="owner@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full pl-3.5 py-3 rounded-xl bg-bg-card/80 border-border-default text-text-primary placeholder:text-text-secondary text-sm"
              placeholder="Create a password"
            />
          </div>
          <button
            type="submit"
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition"
          >
            <User className="w-4 h-4" /> Sign in and accept
          </button>
        </form>
      )}

      {invitationId && (
        <p className="mt-5 text-[11px] text-text-secondary text-center">Invitation {invitationId}</p>
      )}
    </div>
  );
}