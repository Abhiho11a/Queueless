
import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import {
  Monitor,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  Save,
  Loader2,
  Users,
  Clock,
  Mail,
  Lock,
  Tag,
  FileText,
  Power,
} from 'lucide-react';
import {
  StatusBadge,
  LoadingState,
  EmptyState,
  ErrorState,
} from './OrgWorkspaceUi';

const INITIAL_FORM = {
  name: '',
  category: '',
  description: '',
  staffEmail: '',
  staffPassword: '',
  maxQueueCapacity: 20,
  minWaitingTime: 5,
  estimatedServiceDuration: 15,
};

export default function ManageSection({ org: _org }) {
  const [counters, setCounters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingCounter, setEditingCounter] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const loadCounters = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const res = await orgWorkspaceApi.getCounters();
      setCounters(res?.data || []);
    } catch (err) {
      setError(err?.message || 'Failed to load counters.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCounters();
  }, [loadCounters]);

  const updateField = (e) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const openCreateForm = () => {
    setEditingCounter(null);
    setForm(INITIAL_FORM);
    setShowForm(true);
  };

  const openEditForm = (counter) => {
    setEditingCounter(counter);
    const qc = counter.queueConfiguration || {};
    setForm({
      name: counter.name || counter.counterNumber || '',
      category: counter.category || '',
      description: counter.description || '',
      staffEmail: counter.adminEmail || '',
      staffPassword: '',
      maxQueueCapacity: qc.maxQueueCapacity ?? counter.maxQueueCapacity ?? 20,
      minWaitingTime: qc.minWaitingTime ?? counter.minWaitingTime ?? 5,
      estimatedServiceDuration: qc.estimatedServiceDuration ?? 15,
    });

    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      setSaving(true);
      setError('');

      const payload = {
        name: form.name,
        category: form.category,
        description: form.description,
        queueConfiguration: {
          maxQueueCapacity: Number(form.maxQueueCapacity),
          minWaitingTime: Number(form.minWaitingTime),
          estimatedServiceDuration: Number(form.estimatedServiceDuration) || 15,
        },
      };

      if (editingCounter) {
        await orgWorkspaceApi.updateCounter(editingCounter._id, payload);
      } else {
        await orgWorkspaceApi.createCounter({
          ...payload,
          adminEmail: form.staffEmail,
          adminPassword: form.staffPassword,
          status: 'ACTIVE',
        });
      }

      setShowForm(false);
      setEditingCounter(null);
      setForm(INITIAL_FORM);

      await loadCounters();
    } catch (err) {
      setError(err?.message || 'Failed to save counter.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (counter) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete ${counter.name}?`
    );

    if (!confirmed) return;

    try {
      setError('');

      await orgWorkspaceApi.deleteCounter(counter._id);

      await loadCounters();
    } catch (err) {
      setError(err?.message || 'Failed to delete counter.');
    }
  };

  const handleToggleStatus = async (counter) => {
    const nextStatus = counter.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      setError('');
      await orgWorkspaceApi.updateCounterStatus(counter._id, { status: nextStatus });
      await loadCounters();
    } catch (err) {
      setError(err?.message || 'Failed to update counter status.');
    }
  };

  return (
    <div className="space-y-6">

      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Monitor className="w-5 h-5 text-accent-primary" />
            <h2 className="text-xl font-bold text-text-primary">
              Counter Management
            </h2>
          </div>

          <p className="text-sm text-text-muted mt-1">
            Create counters, assign staff and manage queue settings.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={loadCounters}
            className="p-2.5 rounded-xl border border-border-default
              text-text-secondary hover:bg-bg-primary transition"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={openCreateForm}
            className="flex items-center gap-2 px-4 py-2.5
              rounded-xl bg-brand-600 text-white font-semibold
              text-sm hover:bg-brand-700 transition"
          >
            <Plus className="w-4 h-4" />
            Create Counter
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} />}

      {/* CREATE / EDIT FORM */}
      {showForm && (
        <div className="bg-bg-card border border-border-default
          rounded-2xl p-6 space-y-5">

          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-lg font-bold text-text-primary">
                {editingCounter ? 'Edit Counter' : 'Create New Counter'}
              </h3>

              <p className="text-xs text-text-muted mt-1">
                Configure counter information and queue settings.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-2 rounded-lg hover:bg-bg-primary"
            >
              <X className="w-5 h-5 text-text-muted" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">

            {/* COUNTER DETAILS */}
            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-text-primary">
                Counter Information
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                <FormField
                  label="Counter Name"
                  icon={Monitor}
                  name="name"
                  value={form.name}
                  onChange={updateField}
                  placeholder="e.g. General Consultation"
                  required
                />

                <FormField
                  label="Category"
                  icon={Tag}
                  name="category"
                  value={form.category}
                  onChange={updateField}
                  placeholder="e.g. Healthcare"
                  required
                />

              </div>

              <FormField
                label="Description"
                icon={FileText}
                name="description"
                value={form.description}
                onChange={updateField}
                placeholder="Describe the services available at this counter"
              />
            </div>

            {/* STAFF ACCOUNT */}
            {!editingCounter && (
              <div className="space-y-4 pt-4 border-t border-border-default">

                <h4 className="text-sm font-semibold text-text-primary">
                  Counter Handler Account
                </h4>

                <p className="text-xs text-text-muted">
                  Create login credentials for the staff member
                  responsible for managing this counter.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                  <FormField
                    label="Staff Email"
                    icon={Mail}
                    name="staffEmail"
                    type="email"
                    value={form.staffEmail}
                    onChange={updateField}
                    placeholder="staff@example.com"
                    required
                  />

                  <FormField
                    label="Initial Password"
                    icon={Lock}
                    name="staffPassword"
                    type="password"
                    value={form.staffPassword}
                    onChange={updateField}
                    placeholder="Create initial password"
                    required
                  />

                </div>
              </div>
            )}

            {/* QUEUE SETTINGS */}
            <div className="space-y-4 pt-4 border-t border-border-default">

              <h4 className="text-sm font-semibold text-text-primary">
                Queue Configuration
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                <FormField
                  label="Maximum Queue Capacity (0 = unlimited)"
                  icon={Users}
                  name="maxQueueCapacity"
                  type="number"
                  min="0"
                  value={form.maxQueueCapacity}
                  onChange={updateField}
                  required
                />

                <FormField
                  label="Minimum Waiting Time (minutes)"
                  icon={Clock}
                  name="minWaitingTime"
                  type="number"
                  min="0"
                  value={form.minWaitingTime}
                  onChange={updateField}
                  required
                />

                <FormField
                  label="Avg. Service Duration (minutes)"
                  icon={Clock}
                  name="estimatedServiceDuration"
                  type="number"
                  min="1"
                  value={form.estimatedServiceDuration}
                  onChange={updateField}
                  required
                />

              </div>

              <p className="text-xs text-text-muted">
                These settings should control the queue capacity and
                minimum waiting-time estimate displayed to customers.
              </p>
            </div>

            {/* ACTIONS */}
            <div className="flex justify-end gap-3 pt-4 border-t border-border-default">

              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-xl border
                  border-border-default text-text-secondary text-sm"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5
                  rounded-xl bg-brand-600 text-white font-semibold
                  text-sm disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}

                {saving ? 'Saving...' : editingCounter
                  ? 'Save Changes'
                  : 'Create Counter'}
              </button>

            </div>

          </form>
        </div>
      )}

      {/* COUNTER LIST */}
      {loading ? (
        <LoadingState />
      ) : counters.length === 0 ? (
        <EmptyState
          title="No counters created yet"
          description="Create your first counter to start managing queues."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

          {counters.map((counter) => (
            <div
              key={counter._id}
              className="bg-bg-card border border-border-default
                rounded-2xl p-5 space-y-4"
            >

              <div className="flex justify-between items-start">

                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-brand-600/10
                    flex items-center justify-center">
                    <Monitor className="w-5 h-5 text-accent-primary" />
                  </div>

                  <div>
                    <h3 className="font-bold text-text-primary">
                      {counter.name}
                    </h3>

                    <p className="text-xs text-text-muted">
                      {counter.category}
                    </p>
                  </div>
                </div>

                <StatusBadge status={counter.status} />
              </div>

              <p className="text-sm text-text-muted">
                {counter.description || 'No description provided.'}
              </p>

              <div className="grid grid-cols-2 gap-3">
                {(() => {
                  const qc = counter.queueConfiguration || {};
                  const cap = qc.maxQueueCapacity ?? counter.maxQueueCapacity;
                  const minWait = qc.minWaitingTime ?? counter.minWaitingTime;
                  const avg = qc.estimatedServiceDuration ?? counter.averageServiceDuration;
                  const prefix = qc.tokenPrefix;
                  return (<>
                    <InfoItem icon={Users} label="Queue capacity" value={cap > 0 ? cap : (cap === 0 ? 'Unlimited' : 'Not configured')} />
                    <InfoItem icon={Clock} label="Minimum wait" value={minWait != null ? `${minWait} min` : 'Not configured'} />
                    <InfoItem icon={Clock} label="Avg. duration" value={avg != null ? `~${avg} min` : 'Not configured'} />
                    <InfoItem icon={Clock} label="Token prefix" value={prefix || 'Q'} />
                  </>);
                })()}
              </div>

              <div className="flex justify-between items-center
                pt-3 border-t border-border-default">

                <span className="text-xs text-text-muted">
                  {counter.staffEmail || 'No handler assigned'}
                </span>

                <div className="flex gap-2">

                  <button
                    onClick={() => handleToggleStatus(counter)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      counter.status === 'ACTIVE'
                        ? 'bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 border border-amber-500/20'
                        : 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 border border-emerald-500/20'
                    }`}
                    title={counter.status === 'ACTIVE' ? 'Set counter inactive' : 'Set counter active'}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {counter.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                  </button>

                  <button
                    onClick={() => openEditForm(counter)}
                    className="p-2 rounded-lg text-text-secondary
                      hover:bg-bg-primary"
                    title="Edit counter"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleDelete(counter)}
                    className="p-2 rounded-lg text-red-500
                      hover:bg-red-500/10"
                    title="Delete counter"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                </div>
              </div>

            </div>
          ))}

        </div>
      )}
    </div>
  );
}

function FormField({
  label,
  icon: Icon,
  name,
  value,
  onChange,
  placeholder,
  type = 'text',
  required = false,
  min,
}) {
  return (
    <div>
      <label className="block text-xs font-medium
        text-text-secondary mb-1.5">
        {label}
      </label>

      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3 top-1/2
            -translate-y-1/2 w-4 h-4 text-text-muted" />
        )}

        <input
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          min={min}
          className={`w-full bg-bg-primary border border-border-default
            rounded-xl py-2.5 text-sm text-text-primary
            focus:outline-none focus:ring-2 focus:ring-accent-primary/40
            ${Icon ? 'pl-10 pr-3' : 'px-3'}`}
        />
      </div>
    </div>
  );
}

function InfoItem({ icon: Icon, label, value }) {
  return (
    <div className="bg-bg-primary rounded-xl p-3">
      <div className="flex items-center gap-2 text-text-muted mb-1">
        <Icon className="w-3.5 h-3.5" />
        <span className="text-xs">{label}</span>
      </div>

      <p className="text-sm font-semibold text-text-primary">
        {value}
      </p>
    </div>
  );
}
