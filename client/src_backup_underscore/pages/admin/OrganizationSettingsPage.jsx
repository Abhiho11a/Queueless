import React, { useState, useEffect } from 'react';
import { organizationApi } from '../../api/organization.api';
import { 
  Building2, 
  Save, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  Sliders, 
  Plus, 
  Building
} from 'lucide-react';

export default function OrganizationSettingsPage() {
  const [orgData, setOrgData] = useState(null);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // Form states
  const [name, setName] = useState('');
  const [industryType, setIndustryType] = useState('OTHER');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [allowWalkIns, setAllowWalkIns] = useState(true);
  const [allowAppointments, setAllowAppointments] = useState(true);
  const [maxAdvanceBookingDays, setMaxAdvanceBookingDays] = useState(7);

  // New branch form state
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const fetchOrg = async () => {
    try {
      setLoading(true);
      const res = await organizationApi.getMyOrg();
      const org = res.data.organization;
      setOrgData(org);
      setBranches(res.data.branches);
      setName(org.name);
      setIndustryType(org.industryType);
      setPrimaryColor(org.branding?.primaryColor || '#4f46e5');
      setAllowWalkIns(org.settings?.allowWalkIns ?? true);
      setAllowAppointments(org.settings?.allowAppointments ?? true);
      setMaxAdvanceBookingDays(org.settings?.maxAdvanceBookingDays ?? 7);
    } catch (err) {
      setError(err.message || 'Failed to load organization settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrg();
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMessage(null);
      setError(null);
      await organizationApi.update(orgData._id, {
        name,
        industryType,
        branding: { primaryColor },
        settings: { allowWalkIns, allowAppointments, maxAdvanceBookingDays },
      });
      setMessage('Organization settings saved successfully!');
    } catch (err) {
      setError(err.message || 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBranch = async (e) => {
    e.preventDefault();
    if (!newBranchName || !newBranchCode) return;
    try {
      setCreatingBranch(true);
      await organizationApi.createBranch(orgData._id, {
        name: newBranchName,
        code: newBranchCode,
      });
      setNewBranchName('');
      setNewBranchCode('');
      fetchOrg();
    } catch (err) {
      setError(err.message || 'Failed to create branch');
    } finally {
      setCreatingBranch(false);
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
      {/* Page Header */}
      <div className="border-b border-border-default pb-5">
        <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
          <Building2 className="w-6 h-6 text-brand-600" />
          Tenant Organization Settings
        </h1>
        <p className="text-xs text-text-secondary mt-1">
          Manage your organization profile, industry branding, operating rules, and branch locations.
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
        {/* Main Settings Form */}
        <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
          <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-brand-600" />
            General Profile & Rules
          </h2>

          <form onSubmit={handleSaveSettings} className="space-y-5 text-xs">
            <div>
              <label className="block font-medium text-text-secondary mb-1">Organization Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
                required
              />
            </div>

            <div>
              <label className="block font-medium text-text-secondary mb-1">Industry Vertical</label>
              <select
                value={industryType}
                onChange={(e) => setIndustryType(e.target.value)}
                className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50"
              >
                <option value="HEALTHCARE">Healthcare / Hospital</option>
                <option value="EDUCATION">Education / University</option>
                <option value="BANKING">Banking / Finance</option>
                <option value="GOVERNMENT">Government Desk</option>
                <option value="RETAIL">Retail Store</option>
                <option value="SERVICE_CENTER">Service Center</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div className="border-t border-border-default pt-4">
              <label className="block font-medium text-text-secondary mb-2">Queue & Booking Rules</label>
              <div className="space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowWalkIns}
                    onChange={(e) => setAllowWalkIns(e.target.checked)}
                    className="w-4 h-4 rounded border-border-default bg-bg-card text-brand-500 focus:ring-brand-500/50"
                  />
                  <span>Allow Walk-In Virtual Queue Tickets</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowAppointments}
                    onChange={(e) => setAllowAppointments(e.target.checked)}
                    className="w-4 h-4 rounded border-border-default bg-bg-card text-brand-500 focus:ring-brand-500/50"
                  />
                  <span>Allow Advance Online Appointment Booking</span>
                </label>
                <div className="max-w-xs pl-7">
                  <label htmlFor="max-advance-booking-days" className="block text-text-secondary mb-1">
                    Maximum advance booking window (days)
                  </label>
                  <input
                    id="max-advance-booking-days"
                    type="number"
                    min="1"
                    max="30"
                    value={maxAdvanceBookingDays}
                    onChange={(e) => setMaxAdvanceBookingDays(Number(e.target.value))}
                    disabled={!allowAppointments}
                    className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2.5 text-text-primary focus:outline-none focus:ring-2 focus:border-brand-500/50 disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-border-default pt-4 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-semibold flex items-center gap-2 shadow-lg shadow-brand-600/30 transition"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Profile Settings</span>
              </button>
            </div>
          </form>
        </div>

        {/* Branch Management Panel */}
        <div className="space-y-6">
          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
              <Building className="w-4 h-4 text-indigo-600" />
              Branches ({branches.length})
            </h2>

            <div className="space-y-3 mb-6">
              {branches.map((b) => (
                <div
                  key={b._id}
                  className="p-3 rounded-xl bg-bg-secondary border border-border-default flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold text-text-primary">{b.name}</p>
                    <p className="text-[10px] text-slate-500 font-mono">CODE: {b.code}</p>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-semibold border border-emerald-500/20">
                    Active
                  </span>
                </div>
              ))}
            </div>

            {/* Quick Add Branch Form */}
            <form onSubmit={handleCreateBranch} className="space-y-3 border-t border-border-default pt-4 text-xs">
              <h3 className="font-semibold text-slate-600">Add New Branch</h3>
              <input
                type="text"
                placeholder="Branch Name (e.g. North Campus)"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                required
              />
              <input
                type="text"
                placeholder="Code (e.g. NORTH)"
                value={newBranchCode}
                onChange={(e) => setNewBranchCode(e.target.value)}
                className="w-full bg-bg-card/80 border-border-default rounded-xl px-3 py-2 text-text-primary uppercase focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                required
              />
              <button
                type="submit"
                disabled={creatingBranch}
                className="w-full py-2 rounded-xl bg-bg-secondary hover:bg-bg-card font-semibold text-text-secondary flex items-center justify-center gap-1.5 border border-border-default transition"
              >
                {creatingBranch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Add Branch</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

