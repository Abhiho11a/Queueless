import React, { useState, useEffect, useCallback } from 'react';
import { staffApi } from '../../api/staff.api';
import { organizationApi } from '../../api/organization.api';
import {
  Users,
  UserPlus,
  Mail,
  Building,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';

export default function StaffManagementPage() {
  const [staffList, setStaffList] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  // New staff form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [staffRes, orgRes] = await Promise.all([
        staffApi.list(),
        organizationApi.getMyOrg(),
      ]);
      setStaffList(staffRes.data || []);
      const loadedBranches = orgRes.data.branches || [];
      setBranches(loadedBranches);
      if (loadedBranches.length > 0) {
        setSelectedBranchId((current) => current || loadedBranches[0]._id);
      }
    } catch (err) {
      setError(err.message || 'Failed to load staff records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!name || !email || !password) return;

    try {
      setSubmitting(true);
      setError(null);
      setMessage(null);
      await staffApi.create({
        name,
        email,
        password,
        phone,
        assignedBranchId: selectedBranchId || null,
      });

      setName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setMessage('Staff operator registered successfully!');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to create staff member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStaff = async (id) => {
    if (!window.confirm('Are you sure you want to deactivate this staff operator?')) return;
    try {
      await staffApi.delete(id);
      setMessage('Staff member deactivated successfully.');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to deactivate staff member.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 text-brand-500 animate-spin mb-3" />
        <p className="text-xs text-text-muted font-medium">Loading staff members...</p>
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-10 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-default pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary flex items-center gap-2.5">
            <Users className="w-7 h-7 text-brand-600" />
            <span>Counter Operators & Staff</span>
          </h1>
          <p className="text-xs text-text-secondary mt-1">
            Invite, assign, and manage staff members authorized to operate physical counter desks.
          </p>
        </div>
      </div>

        {/* Alerts */}
        {message && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Create Staff Form */}
          <div className="bg-bg-card/50 border-border-default rounded-3xl p-6 backdrop-blur lg:col-span-1 h-fit">
            <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-brand-600" />
              <span>Register New Operator</span>
            </h2>

            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Jordan Smith"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-bg-card border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="operator@organization.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-bg-card border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Initial Password</label>
                <input
                  type="password"
                  required
                  placeholder="Temporary password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-bg-card border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Phone Number (Optional)</label>
                <input
                  type="text"
                  placeholder="+1-555-0100"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-bg-card border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1">Assigned Branch</label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full bg-bg-card border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-500"
                >
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold shadow-lg shadow-brand-600/30 transition flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Create Operator Account</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Staff List Table */}
          <div className="bg-bg-card/60 border-border-default rounded-3xl p-6 backdrop-blur lg:col-span-2">
            <h2 className="text-base font-bold text-text-primary mb-4">
              Registered Staff ({staffList.length})
            </h2>

            <div className="space-y-3">
              {staffList.map((member) => (
                <div
                  key={member._id}
                  className="p-4 rounded-2xl bg-bg-card/70 border-border-default flex items-center justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-text-primary text-sm">{member.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          member.role === 'ORGANIZATION_ADMIN'
                            ? 'bg-purple-500/10 text-purple-600 border-purple-500/20'
                            : 'bg-brand-500/10 text-brand-600 border-brand-500/20'
                        }`}
                      >
                        {member.role}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          member.status === 'ACTIVE'
                            ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                        }`}
                      >
                        {member.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-text-secondary">
                      <div className="flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-text-muted" />
                        <span>{member.email}</span>
                      </div>
                      {member.assignedBranchId && (
                        <div className="flex items-center gap-1">
                          <Building className="w-3.5 h-3.5 text-text-muted" />
                          <span>Branch: {member.assignedBranchId.name || member.assignedBranchId.code}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {member.role !== 'ORGANIZATION_ADMIN' && member.status === 'ACTIVE' && (
                    <button
                      onClick={() => handleDeleteStaff(member._id)}
                      className="p-2 rounded-xl text-text-secondary hover:text-rose-600 hover:bg-rose-500/10 transition"
                      title="Deactivate staff account"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
    </div>
  );
}





