import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import {
  Building2,
  Search,
  Plus,
  X,
  ExternalLink,
  Loader2,
  Mail,
  User,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';

const ORG_STATUSES = ['ALL', 'ACTIVE', 'ONBOARDING', 'PENDING_OWNER_ACTIVATION', 'INACTIVE', 'SUSPENDED', 'ARCHIVED'];
const INDUSTRIES = ['HEALTHCARE', 'EDUCATION', 'BANKING', 'GOVERNMENT', 'RETAIL', 'SERVICE_CENTER', 'OTHER'];

function CreateOrganizationModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    industryType: 'OTHER',
    slug: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const update = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await superAdminApi.provisionOrganizationWithAdmin({
        name: form.name,
        slug: form.slug || undefined,
        industryType: form.industryType,
        adminName: form.adminName,
        adminEmail: form.adminEmail,
        adminPassword: form.adminPassword,
      });
      setForm((current) => ({ ...current, adminPassword: '', confirmPassword: '' }));
      setResult(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const passwordsMatch = form.adminPassword === form.confirmPassword;
  const passwordIsValid = form.adminPassword.length >= 8 && /[A-Za-z]/.test(form.adminPassword) && /\d/.test(form.adminPassword);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-bg-primary/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-bg-card/90 border border-border-default rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border border-border-default/80 rounded-t-2xl">
          <h3 className="font-bold text-text-primary">Create Organization & Admin Account</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-bg-card/80 text-text-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="p-6 space-y-4">
            <div className="rounded-xl bg-status-success/10 border border-status-success/20 p-4 text-sm text-status-success/80">
              Organization and admin account provisioned.
            </div>
            <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4 space-y-2 text-sm">
              <p className="flex items-center gap-2 text-text-muted/40">
                <Building2 className="w-4 h-4 text-accent-primary" /> {result.organization.name}
                <span className="text-text-muted/50">/{result.organization.slug}</span>
              </p>
              <p className="flex items-center gap-2 text-text-muted/40">
                <User className="w-4 h-4 text-text-primary" /> {result.user.email}
              </p>
              <p className="flex items-center gap-2 text-text-muted/40">
                <ShieldCheck className="w-4 h-4 text-status-success" /> {result.membership.status} owner membership
              </p>
              <p className="flex items-center gap-2 text-text-muted/40">
                <AlertTriangle className="w-4 h-4" /> Admin must change password on first login
              </p>
            </div>
            <button
              onClick={() => { if (onCreated) onCreated(result); onClose(); }}
              className="w-full px-4 py-2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-sm font-semibold transition"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="p-6 space-y-4">
            {error && (
              <div className="rounded-xl bg-danger/10 border border-danger/20 p-3 text-sm text-danger/80">{error}</div>
            )}
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Organization Name *</label>
              <input
                value={form.name}
                onChange={update('name')}
                required
                placeholder="Acme Hospital"
                className="w-full px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Organization Slug</label>
              <input
                value={form.slug}
                onChange={update('slug')}
                placeholder="acme-hospital"
                className="w-full px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Industry Type</label>
              <select
                value={form.industryType}
                onChange={update('industryType')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
              >
                {INDUSTRIES.map((i) => (
                  <option key={i} value={i}>{i}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Admin Full Name *</label>
              <input
                value={form.adminName}
                onChange={update('adminName')}
                required
                placeholder="Jane Doe"
                className="w-full px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Admin Email *</label>
              <input
                type="email"
                value={form.adminEmail}
                onChange={update('adminEmail')}
                required
                placeholder="admin@acme.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Initial Password *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.adminPassword}
                  onChange={update('adminPassword')}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full pr-10 px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted/50 hover:text-text-primary transition"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {form.adminPassword && !passwordIsValid && (
                <p className="text-[10px] text-text-muted/50 mt-1">Use at least 8 characters, including a letter and a number.</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-muted/40 mb-1.5">Confirm Password *</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={form.confirmPassword}
                  onChange={update('confirmPassword')}
                  required
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full pr-10 px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted/50 hover:text-text-primary transition"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                {!passwordsMatch && form.confirmPassword && (
                  <p className="text-[10px] text-text-muted/50 mt-1">Passwords do not match</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting || !passwordsMatch || !passwordIsValid}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold disabled:opacity-50 transition"
              >
                {submitting ? <Loader2 className="w-4 h_4 animate_spin" /> : <Plus className="w-4 h_4" />}
                {submitting ? 'Provisioning…' : 'Create Organization & Admin'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-bg-card/80 hover:bg-bg-card/90 text-text-primary text-sm font-medium border border-border-default transition"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function OrganizationDetail({ organization, onBack }) {
  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-xs text-text-muted/50 hover:text-text-primary transition">← Back to organizations</button>
      <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-bg-card/50 border border-border-default flex items-center justify-center">
            <Building2 className="w-6 h-6 text-accent-primary" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-text-primary">{organization.name}</h2>
            <p className="text-sm text-text-muted/40">/{organization.slug}</p>
          </div>
          <div className="ml-auto"><StatusBadge status={organization.status} /></div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4">
            <p className="text-xs text-text-muted/40">Industry</p>
            <p className="text-sm font-bold text-text-primary mt-1">{organization.industryType || 'OTHER'}</p>
          </div>
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4">
            <p className="text-xs text-text-muted/40">Branches</p>
            <p className="text-sm font-bold text-text-primary mt-1">{organization.branchCount ?? 0}</p>
          </div>
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4">
            <p className="text-xs text-text-muted/40">Services</p>
            <p className="text-sm font-bold text-text-primary mt-1">{organization.serviceCount ?? 0}</p>
          </div>
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4">
            <p className="text-xs text-text-muted/40">Created</p>
            <p className="text-sm font-bold text-text-primary mt-1">{new Date(organization.createdAt).toLocaleDateString()}</p>
          </div>
        </div>
      </div>

      <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6">
        <h3 className="font-bold text-text-primary mb-4">Organization Administrator</h3>
        {organization.adminEmail && (
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4 flex items-center gap-4 mb-3">
            <User className="w-5 h-5 text-text-primary" />
            <div className="flex-1">
              <p className="text-sm text-text-primary">{organization.adminName || 'Organization Admin'}</p>
              <p className="text-xs text-text-muted/40">{organization.adminEmail}</p>
            </div>
            <StatusBadge status={organization.ownerMembershipStatus || 'UNKNOWN'} />
          </div>
        )}
        <h4 className="text-xs font-semibold text-text-muted/40 mb-3">Legacy owner invitation</h4>
        {organization && organization.__detailOwnerInvitation ? (
          <div className="rounded-xl bg-bg-card/50 border border-border-default/60 p-4 flex items-center gap-4">
            <Mail className="w-5 h-5 text-warning" />
            <div className="flex-1">
              <p className="text-sm text-text-primary">{organization.__detailOwnerInvitation.email}</p>
              <p className="text-[11px] text-text-muted/50">Invited {new Date(organization.__detailOwnerInvitation.createdAt).toLocaleString()}</p>
            </div>
            <StatusBadge status={organization.__detailOwnerInvitation.status} />
          </div>
        ) : (
          <p className="text-sm text-text-muted/50">No owner invitation on record.</p>
        )}
      </div>
    </div>
  );
}

export default function OrganizationsSection() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listOrganizations({ search, status, page, limit: 10 });
      setItems(res.data.items || []);
      setPagination(res.data.pagination);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (org) => {
    setSelected(org);
    try {
      const res = await superAdminApi.getOrganization(org._id);
      setSelectedDetail(res.data);
    } catch {
      setSelectedDetail(null);
    }
  };

  if (selected) {
    const detail = selectedDetail?.organization ? { ...selectedDetail.organization, __detailOwnerInvitation: selectedDetail.ownerInvitation } : selected;
    return <OrganizationDetail organization={detail} onBack={() => { setSelected(null); setSelectedDetail(null); }} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Organizations</h2>
          <p className="text-xs text-text-muted/50 mt-0.5">Every tenant across the platform</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-sm font-semibold transition self-start"
        >
          <Plus className="w-4 h_4" /> Create Organization
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h_4 text-text-muted/50" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by name or slug…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50"
          />
        </div>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="px-3.5 py-2.5 rounded-xl bg-bg-card/80 border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/50"
        >
          {ORG_STATUSES.map((s) => (
            <option key={s} value={s}>{s === 'ALL' ? 'All statuses' : s}</option>
          ))}
        </select>
      </div>

      <div className="bg-bg-card/60 border border-border-default rounded-2xl overflow-hidden">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState message={search || status !== 'ALL' ? 'No organizations match your filters.' : 'No organizations on the platform yet.'} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-text-muted/40 border-b border-border-default">
                    <th className="px-5 py-3 font-semibold">Organization</th>
                    <th className="px-5 py-3 font-semibold">Industry</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Organization Admin</th>
                    <th className="px-5 py-3 font-semibold">Created</th>
                    <th className="px-5 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((o) => (
                    <tr key={o._id} className="border-b border-border-default/60 last:border-0 hover:bg-bg-card/40 transition">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-bg-card/50 border border-border-default flex items-center justify-center">
                            <Building2 className="w-4 h-4 text-accent-primary" />
                          </div>
                          <div>
                            <p className="font-medium text-text-primary">{o.name}</p>
                            <p className="text-[11px] text-text-muted/50">/{o.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-text-muted/40">{o.industryType || 'OTHER'}</td>
                      <td className="px-5 py-4"><StatusBadge status={o.status} /></td>
                      <td className="px-5 py-4">
                        {o.adminEmail || o.ownerInvitation ? (
                          <div>
                            <p className="text-xs text-text-muted/40">{o.adminEmail || o.ownerInvitation.email}</p>
                            <StatusBadge status={o.ownerMembershipStatus || o.ownerInvitation?.status || 'UNKNOWN'} />
                          </div>
                        ) : (
                          <span className="text-xs text-text-muted/50">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-text-muted/40 text-xs">{new Date(o.createdAt).toLocaleDateString()}</td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openDetail(o)}
                            className="p-2 rounded-lg hover:bg-bg-card/30 text-text-primary/70 transition"
                            title="View details"
                          >
                            <ExternalLink className="w-4 h_4" />
                          </button>
                          <button
                            onClick={async () => {
                              if (window.confirm(`Delete organization "${o.name}"? This action cannot be undone.`)) {
                                try {
                                  await superAdminApi.deleteOrganization(o._id);
                                  load();
                                } catch (e) {
                                  alert(e.message || 'Failed to delete organization');
                                }
                              }
                            }}
                            className="p-2 rounded-lg hover:bg-danger/10 text-danger/60 hover:text-danger/40 transition"
                            title="Delete organization"
                          >
                            <Trash2 className="w-4 h_4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination pagination={pagination} onPage={setPage} />
          </>
        )}
      </div>

      {showCreate && <CreateOrganizationModal onClose={() => setShowCreate(false)} onCreated={load} />}
    </div>
  );
}