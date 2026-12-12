import React, { useState, useEffect, useCallback } from 'react';
import { hierarchyApi } from '../../api/hierarchy.api';
import {
  Monitor,
  Plus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Users,
  Clock,
  Trash2,
  Pencil,
  Power,
} from 'lucide-react';

/**
 * CounterManagementPage â€” Simplified architecture (Organization â†’ Counters).
 * Each counter has user-configurable fields: name, category, description,
 * and admin email/password for counter management (call next, pause, etc.).
 */
export default function CounterManagementPage() {
  const [counters, setCounters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // Form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [editingId, setEditingId] = useState(null);

  const loadCounters = useCallback(async () => {
    try {
      setLoading(true);
      const res = await hierarchyApi.getCounters();
      setCounters(res.data || []);
    } catch (err) {
      setError(err.message || 'Failed to load counters.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCounters();
  }, [loadCounters]);

  const resetForm = () => {
    setName('');
    setCategory('');
    setDescription('');
    setAdminEmail('');
    setAdminPassword('');
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !category.trim()) return;

    try {
      setSubmitting(true);
      setError(null);
      setMessage(null);
      if (editingId) {
        await hierarchyApi.updateCounter(editingId, {
          name: name.trim(),
          category: category.trim(),
          description: description.trim(),
        });
        setMessage('Counter updated successfully!');
      } else {
        await hierarchyApi.createCounter({
          name: name.trim(),
          category: category.trim(),
          description: description.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword: adminPassword.trim(),
        });
        setMessage('Counter created successfully!');
      }
      resetForm();
      loadCounters();
    } catch (err) {
      setError(err.message || 'Failed to save counter');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (counter) => {
    setEditingId(counter._id);
    setName(counter.name || counter.counterNumber || '');
    setCategory(counter.category || '');
    setDescription(counter.description || '');
    setError(null);
    setMessage(null);
  };

  const handleToggleStatus = async (counter) => {
    try {
      setError(null);
      const nextStatus = counter.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await hierarchyApi.updateCounterStatus(counter._id, { status: nextStatus });
      setMessage(`Counter ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'} successfully!`);
      loadCounters();
    } catch (err) {
      setError(err.message || 'Failed to update counter status');
    }
  };

  const handleDelete = async (counter) => {
    if (!window.confirm(`Delete counter "${counter.name || counter.counterNumber}"? This cannot be undone.`)) return;
    try {
      setError(null);
      await hierarchyApi.deleteCounter(counter._id);
      setMessage('Counter deleted successfully!');
      loadCounters();
    } catch (err) {
      setError(err.message || 'Failed to delete counter');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-10 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="border-b border-border-default pb-5">
        <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
          <Monitor className="w-6 h-6 text-brand-600" />
          Counters
        </h1>
        <p className="text-xs text-text-secondary mt-1">
          Create and manage service counters for your organization.
        </p>
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Counter Creator / Editor Panel */}
        <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
          <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-indigo-600" />
            {editingId ? 'Edit Counter' : 'Create Counter'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-text-secondary mb-1">Counter Name <span className="text-rose-600">*</span></label>
              <input
                type="text"
                placeholder="e.g. Counter 1, Teller Desk"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-text-secondary mb-1">Category <span className="text-rose-600">*</span></label>
              <input
                type="text"
                placeholder="e.g. Cash Services, Support"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-text-secondary mb-1">Description (optional)</label>
              <textarea
                placeholder="What is this counter for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="w-full bg-bg-secondary border border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50 resize-none"
              />
            </div>

            <div>
              <label className="block text-text-secondary mb-1">Admin Email <span className="text-rose-600">*</span></label>
              <input
                type="email"
                placeholder="admin@organization.com"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-text-secondary mb-1">Admin Password <span className="text-rose-600">*</span></label>
              <input
                type="password"
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
                minlength={6}
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !name.trim() || !category.trim()}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:bg-bg-secondary disabled:text-text-secondary text-white font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/30 transition"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{editingId ? 'Save Changes' : 'Create Counter'}</span>
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="w-full py-2 rounded-xl bg-bg-card/80 border-border-default hover:bg-bg-secondary text-text-secondary font-semibold transition"
              >
                Cancel Edit
              </button>
            )}
          </form>
        </div>

        {/* Counter Grid */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h3 className="text-base font-bold text-text-primary mb-4">Your Counters ({counters.length})</h3>

            {counters.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-xs">
                <Monitor className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No counters yet. Create your first counter to start accepting tokens.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {counters.map((c) => (
                  <div
                    key={c._id}
                    className="p-5 rounded-xl bg-bg-card/80 border-border-default hover:border-border-default transition"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-bold text-text-primary text-base flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-brand-600" />
                        {c.name || c.counterNumber}
                      </h4>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold border ${c.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-bg-card/50 text-text-secondary border-border-default'}`}
                      >
                        {c.status}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs text-text-secondary mb-4">
                      {c.category && (
                        <p className="flex items-center gap-2">
                          <span className="text-text-secondary font-semibold">Category:</span>
                          <span className="text-text-secondary">{c.category}</span>
                        </p>
                      )}
                      {c.description && (
                        <p className="text-text-secondary line-clamp-2">{c.description}</p>
                      )}
                      <p className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 text-text-secondary" />
                        <span>Staff: {c.currentStaffId?.name || 'No Staff Assigned'}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-text-secondary" />
                        <span>Waiting: {c.waitingCount ?? 0}</span>
                      </p>
                    </div>

                    <div className="border-t border-border-default pt-3 flex items-center gap-2">
                      <button
                        onClick={() => handleEdit(c)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-bg-card/80 hover:bg-bg-secondary text-text-secondary text-[11px] font-semibold transition"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        onClick={() => handleToggleStatus(c)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition ${c.status === 'ACTIVE' ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 border border-amber-500/20' : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 border border-emerald-500/20'}`}
                      >
                        <Power className="w-3 h-3" />
                        {c.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 border border-rose-500/20 text-[11px] font-semibold transition ml-auto"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}


