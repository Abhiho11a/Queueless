import React, { useState, useEffect, useCallback } from 'react';
import { hierarchyApi } from '../../api/hierarchy.api';
import { organizationApi } from '../../api/organization.api';
import {
  Layers,
  Plus,
  Clock,
  Tag,
  Building,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Briefcase
} from 'lucide-react';

export default function ServiceManagementPage() {
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [departments, setDepartments] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  // New Department Modal/Form
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');

  // New Service Modal/Form
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [servicePrefix, setServicePrefix] = useState('');
  const [estimatedDuration, setEstimatedDuration] = useState(15);
  const [slotCapacity, setSlotCapacity] = useState(1);

  const loadHierarchyData = useCallback(async () => {
    try {
      setLoading(true);
      const orgRes = await organizationApi.getMyOrg();
      const loadedBranches = orgRes.data.branches;
      setBranches(loadedBranches);

      if (loadedBranches.length > 0) {
        const activeBranchId = selectedBranchId || loadedBranches[0]._id;
        if (!selectedBranchId) setSelectedBranchId(activeBranchId);

        const [deptsRes, servicesRes] = await Promise.all([
          hierarchyApi.getDepartments({ branchId: activeBranchId }),
          hierarchyApi.getServices({ branchId: activeBranchId }),
        ]);

        setDepartments(deptsRes.data);
        setServices(servicesRes.data);
        setSelectedDeptId((current) => current || deptsRes.data[0]?._id || '');
      }
    } catch (err) {
      setError(err.message || 'Failed to load department and service data.');
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    loadHierarchyData();
  }, [loadHierarchyData]);

  const handleCreateDepartment = async (e) => {
    e.preventDefault();
    if (!deptName || !deptCode || !selectedBranchId) return;

    try {
      setSubmitting(true);
      setError(null);
      setMessage(null);
      await hierarchyApi.createDepartment({
        branchId: selectedBranchId,
        name: deptName,
        code: deptCode,
      });
      setDeptName('');
      setDeptCode('');
      setMessage('Department created successfully!');
      loadHierarchyData();
    } catch (err) {
      setError(err.message || 'Failed to create department');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateService = async (e) => {
    e.preventDefault();
    if (!serviceName || !servicePrefix || !selectedDeptId || !selectedBranchId) return;

    try {
      setSubmitting(true);
      setError(null);
      setMessage(null);
      await hierarchyApi.createService({
        branchId: selectedBranchId,
        departmentId: selectedDeptId,
        name: serviceName,
        prefix: servicePrefix,
        estimatedDurationMin: Number(estimatedDuration),
        slotCapacity: Number(slotCapacity) || 1,
      });
      setServiceName('');
      setServicePrefix('');
      setSlotCapacity(1);
      setMessage('Service created successfully!');
      loadHierarchyData();
    } catch (err) {
      setError(err.message || 'Failed to create service');
    } finally {
      setSubmitting(false);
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
      {/* Header & Branch Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-default pb-5">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
            <Layers className="w-6 h-6 text-brand-400" />
            Departments & Service Desks
          </h1>
          <p className="text-xs text-text-secondary mt-1">
            Configure operational departments, custom token prefixes, and service duration targets.
          </p>
        </div>

        {branches.length > 0 && (
          <div className="flex items-center space-x-3 bg-bg-card border-border-default rounded-xl px-3 py-1.5">
            <Building className="w-4 h-4 text-text-secondary" />
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="bg-transparent text-xs font-semibold text-text-primary focus:outline-none cursor-pointer"
            >
              {branches.map((b) => (
                <option key={b._id} value={b._id} className="bg-bg-card text-text-primary">
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Department Creator & List */}
        <div className="space-y-6">
          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-indigo-400" />
              Add Department
            </h2>

            <form onSubmit={handleCreateDepartment} className="space-y-4 text-xs">
              <div>
                <label className="block text-text-secondary mb-1">Department Name</label>
                <input
                  type="text"
                  placeholder="e.g. Outpatient Dept / General Billing"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus-border-brand-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-text-secondary mb-1">Department Code</label>
                <input
                  type="text"
                  placeholder="e.g. OPD / BILL"
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  className="w-full bg-bg-card border-border-default rounded-xl px-3.5 py-2 text-text-primary uppercase focus:outline-none focus:ring-2 focus-border-brand-500/50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-text-primary font-semibold flex items-center justify-center gap-2 shadow-lg shadow-brand-600/30 transition"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Create Department</span>
              </button>
            </form>
          </div>

          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h3 className="text-xs font-bold text-text-secondary uppercase tracking-wider mb-3">
              Existing Departments ({departments.length})
            </h3>
            <div className="space-y-2">
              {departments.map((d) => (
                <div
                  key={d._id}
                  className="p-3 rounded-xl bg-bg-card border-border-default flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-text-primary">{d.name}</span>
                  <span className="px-2 py-0.5 rounded font-mono text-text-secondary bg-bg-secondary text-border-default border-border-default">
                    {d.code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Service Creator & Cards */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h2 className="text-base font-bold text-text-primary mb-4 flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-400" />
              Add Queueable Service Desk
            </h2>

            <form onSubmit={handleCreateService} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-text-secondary mb-1">Target Department</label>
                <select
                  value={selectedDeptId}
                  onChange={(e) => setSelectedDeptId(e.target.value)}
                  className="w-full bg-bg-card/80 border border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                  required
                >
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-text-secondary mb-1">Service Name</label>
                <input
                  type="text"
                  placeholder="e.g. General Consultation / Loan Inquiry"
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  className="w-full bg-bg-card/80 border border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-text-secondary mb-1">Token Prefix (e.g. GEN-101)</label>
                <input
                  type="text"
                  placeholder="e.g. GEN / DOC / ACC"
                  value={servicePrefix}
                  onChange={(e) => setServicePrefix(e.target.value)}
                  className="w-full bg-bg-card/80 border border-border-default rounded-xl px-3.5 py-2 text-text-primary uppercase focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-text-secondary mb-1">Est. Duration (Minutes)</label>
                <input
                  type="number"
                  min="1"
                  max="240"
                  value={estimatedDuration}
                  onChange={(e) => setEstimatedDuration(e.target.value)}
                  className="w-full bg-bg-card/80 border border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-text-secondary mb-1">Appointments per Time Slot</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={slotCapacity}
                  onChange={(e) => setSlotCapacity(e.target.value)}
                  className="w-full bg-bg-card/80 border border-border-default rounded-xl px-3.5 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-500/50"
                />
                <p className="text-[11px] text-slate-500 mt-1">How many customers may book the same time slot (1 = one seat).</p>
              </div>

              <div className="md:col-span-2 pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || departments.length === 0}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-text-primary font-semibold flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>Register Service Desk</span>
                </button>
              </div>
            </form>
          </div>

          {/* Existing Services Grid */}
          <div className="bg-bg-card/50 border-border-default rounded-2xl p-6 backdrop-blur">
            <h3 className="text-sm font-bold text-text-primary mb-4">Configured Services ({services.length})</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {services.map((s) => (
                <div
                  key={s._id}
                  className="p-4 rounded-xl bg-bg-card/80 border border-slate-800 hover:border-border-default transition"
                >
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-bold text-text-primary text-sm">{s.name}</h4>
                    <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-brand-500/10 text-brand-400 border border-brand-500/20">
                      {s.prefix}-000
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-text-secondary mt-3 pt-3 border-t border-slate-800/80">
                    <span className="flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-slate-500" />
                      {s.departmentId?.name || 'Department'}
                    </span>
                    <span className="flex items-center gap-1 text-emerald-400 font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      {s.estimatedDurationMin} mins
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                      {s.slotCapacity || 1}/slot
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
