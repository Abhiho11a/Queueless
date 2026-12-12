import React, { useState, useEffect, useCallback } from 'react';
import { orgWorkspaceApi } from '../../api/orgWorkspace.api';
import {
  Building2,
  MapPin,
  FolderTree,
  Layers,
  Monitor,
  Plus,
  Save,
  Loader2,
  Clock,
  Pencil,
} from 'lucide-react';
import { StatusBadge, LoadingState, EmptyState, ErrorState } from './OrgWorkspaceUi';

const TABS = [
  { key: 'profile', label: 'Organization Profile', icon: Building2 },
  { key: 'branches', label: 'Branches', icon: MapPin },
  { key: 'departments', label: 'Departments', icon: FolderTree },
  { key: 'services', label: 'Services', icon: Layers },
  { key: 'counters', label: 'Counters', icon: Monitor },
];

export default function ManageSection({ org }) {
  const [tab, setTab] = useState('profile');
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 border-b border-border-default overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition ${active ? 'text-accent-primary border-accent-primary' : 'text-text-muted hover:text-text-primary border-transparent'}`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
        <h2 className="text-base font-bold text-text-primary mb-1">Organization Profile</h2>
        <p className="text-xs text-text-muted mb-5">Update organization name and industry.</p>

        {tab === 'profile' && <ProfileTab org={org} />}

        {tab === 'branches' && <BranchesTab org={org} />}

        {tab === 'departments' && <DepartmentsTab org={org} />}

        {tab === 'services' && <ServicesTab org={org} />}

        {tab === 'counters' && <CountersTab org={org} />}
      </div>
    </div>
  );
}

function ProfileTab({ org }) {
  const [form, setForm] = useState({ name: '', industryType: 'OTHER' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (org) {
      setForm({ name: org.name || '', industryType: org.industryType || 'OTHER' });
    }
  }, [org]);

  const save = async (e) => {
    e.preventDefault();
    if (!org?._id) return;
    try {
      setSaving(true);
      setMessage(null);
      setError(null);
      await orgWorkspaceApi.updateOrganization(org._id, form);
      setMessage('Organization profile updated.');
    } catch (err) {
      setError(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5 text-xs">
      <div>
        <label className="block font-medium text-text-muted mb-1">Organization Name</label>
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
          required
        />
      </div>

      <div>
        <label className="block font-medium text-text-muted mb-1">Industry Type</label>
        <select
          value={form.industryType}
          onChange={(e) => setForm({ ...form, industryType: e.target.value })}
          className="w-full bg-bg-card border border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
        >
          <option value="OTHER">Other</option>
          <option value="HEALTHCARE">Healthcare</option>
          <option value="FINANCIAL">Financial</option>
          <option value="RETAIL">Retail</option>
          <option value="EDUCATION">Education</option>
          <option value="GOVERNMENT">Government</option>
          <option value="HOSPITALITY">Hospitality</option>
          <option value="TECHNOLOGY">Technology</option>
        </select>
      </div>
    </form>
  );
}

function BranchesTab({ org }) {
  const [branches, setBranches] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.listBranches();
      const data = res?.data || [];
      setError(null);
      setBranches(data);
    } catch (err) {
      setError(err?.message || 'Failed to load branches.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const branchElements = branches?.map((b) => (
    <div key={b._id} className="px-5 py-4 flex items-center justify-between">
      <div>
        <p className="font-semibold text-text-primary">{b.name || b.code}</p>
        <p className="text-xs text-text-muted">{b.description || ''}</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge status={b.status} />
      </div>
    </div>
  ));

  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <h2 className="text-base font-bold text-text-primary mb-1">Branches</h2>
      {error && <ErrorState message={error} />}
      {branches !== null && <>{branchElements}</>}
    </div>
  );
}

function DepartmentsTab({ org }) {
  const [departments, setDepartments] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.listDepartments();
      const data = res?.data || [];
      setError(null);
      setDepartments(data);
    } catch (err) {
      setError(err?.message || 'Failed to load departments.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const departmentElements = departments?.map((d) => (
    <div key={d._id} className="px-5 py-4 flex items-center justify-between">
      <div>
        <p className="font-semibold text-text-primary">{d.name || d.code}</p>
        <p className="text-xs text-text-muted">{d.description || ''}</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge status={d.status} />
      </div>
    </div>
  ));

  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <h2 className="text-base font-bold text-text-primary mb-1">Departments</h2>
      {error && <ErrorState message={error} />}
      {departments !== null && <>{departmentElements}</>}
    </div>
  );
}

function ServicesTab({ org }) {
  const [services, setServices] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.listServices();
      const data = res?.data || [];
      setError(null);
      setServices(data);
    } catch (err) {
      setError(err?.message || 'Failed to load services.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const serviceElements = services?.map((s) => (
    <div key={s._id} className="px-5 py-4 flex items-center justify-between">
      <div>
        <p className="font-semibold text-text-primary">{s.name || s.code}</p>
        <p className="text-xs text-text-muted">{s.description || ''}</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge status={s.status} />
      </div>
    </div>
  ));

  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <h2 className="text-base font-bold text-text-primary mb-1">Services</h2>
      {error && <ErrorState message={error} />}
      {services !== null && <>{serviceElements}</>}
    </div>
  );
}

function CountersTab({ org }) {
  const [counters, setCounters] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await orgWorkspaceApi.getCounters();
      const data = res?.data || [];
      setError(null);
      setCounters(data);
    } catch (err) {
      setError(err?.message || 'Failed to load counters.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counterElements = counters?.map((c) => (
    <div key={c._id} className="px-5 py-4 flex items-center justify-between">
      <div>
        <p className="font-semibold text-text-primary">{c.name || c.counterNumber}</p>
        <p className="text-xs text-text-muted">{c.category || ''}</p>
      </div>
      <div className="flex items-center gap-2">
        <StatusBadge status={c.status} />
      </div>
    </div>
  ));

  return (
    <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
      <h2 className="text-base font-bold text-text-primary mb-1">Counters</h2>
      {error && <ErrorState message={error} />}
      {counters !== null && <>{counterElements}</>}
    </div>
  );
}