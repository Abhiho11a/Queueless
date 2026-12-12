const fs=require('fs');
const p='client/src/pages/superadmin/PlatformUsersSection.jsx';
let t=fs.readFileSync(p,'utf8');

const old = `import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import { Users, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';`;
const neu = `import React, { useEffect, useState, useCallback } from 'react';
import { superAdminApi } from '../../api/superAdmin.api';
import { useAuth } from '../../context/AuthContext';
import { Users, Search, ChevronDown, ChevronUp, Trash2, Loader2 } from 'lucide-react';
import { StatusBadge, LoadingState, ErrorState, EmptyState, Pagination } from './SuperAdminUi';`;
if(!t.includes(old)){ console.log('MISS1'); process.exit(1); }
t=t.replace(old,neu);

const old2 = `function UserRow({ user }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);`;
const neu2 = `function UserRow({ user, currentUserId, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isSelf = String(user._id) === String(currentUserId);
  const isSuperAdmin = (user.platformRole || user.role) === 'SUPER_ADMIN';
  const canDelete = !isSelf && !isSuperAdmin;`;
if(!t.includes(old2)){ console.log('MISS2'); process.exit(1); }
t=t.replace(old2,neu2);

const old3 = `  return (
    <div className="border-b border-border-default/60 last:border-0">
      <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-bg-secondary/30 transition">
        <div className="w-9 h-9 rounded-xl bg-bg-card border-border-default flex items-center justify-center flex-shrink-0">
          <Users className="w-4 h-4 text-text-secondary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-text-primary font-medium truncate">{user.name}</p>
          <p className="text-[11px] text-text-secondary truncate">{user.email}</p>
        </div>
        <div className="hidden sm:block text-sm text-text-secondary">{user.membershipCount ?? 0} memberships</div>
        <div className="text-right"><StatusBadge status={user.platformRole || user.role} /></div>
        <button onClick={toggle} className="p-2 rounded-lg hover:bg-bg-secondary text-text-secondary transition">
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>`;
const neu3 = `  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    const label = user.name || user.email || 'this user';
    if (!window.confirm(\`Delete user "\${label}"? This will remove their account and memberships. This cannot be undone.\`)) return;
    try {
      setDeleting(true);
      await superAdminApi.deleteUser(user._id);
      onDeleted?.();
    } catch (e) {
      alert(e?.message || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="border-b border-border-default/60 last:border-0">
      <div className="flex items-center gap-4 px-5 py-3.5 hover:bg-bg-secondary/30 transition">
        <div className="w-9 h-9 rounded-xl bg-bg-card border border-border-default flex items-center justify-center flex-shrink-0">
          <Users className="w-4 h-4 text-text-secondary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-text-primary font-medium truncate">
            {user.name}
            {isSelf && <span className="ml-2 text-[10px] font-semibold text-brand-700">(You)</span>}
          </p>
          <p className="text-[11px] text-text-secondary truncate">{user.email}</p>
        </div>
        <div className="hidden sm:block text-sm text-text-secondary">{user.membershipCount ?? 0} memberships</div>
        <div className="text-right"><StatusBadge status={user.platformRole || user.role} /></div>
        <button
          onClick={handleDelete}
          disabled={!canDelete || deleting}
          className={\`p-2 rounded-lg transition \${canDelete ? 'hover:bg-danger/10 text-danger' : 'text-text-muted/40 cursor-not-allowed'}\`}
          title={isSelf ? 'You cannot delete your own account' : isSuperAdmin ? 'Super admin accounts cannot be deleted' : 'Delete user'}
        >
          {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
        </button>
        <button onClick={toggle} className="p-2 rounded-lg hover:bg-bg-secondary text-text-secondary transition" title={open ? 'Hide details' : 'View details'}>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>`;
if(!t.includes(old3)){ console.log('MISS3'); process.exit(1); }
t=t.replace(old3,neu3);

const old4 = `export default function PlatformUsersSection() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [platformRole, setPlatformRole] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);`;
const neu4 = `export default function PlatformUsersSection() {
  const { user: currentUser } = useAuth();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [platformRole, setPlatformRole] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);`;
if(!t.includes(old4)){ console.log('MISS4'); process.exit(1); }
t=t.replace(old4,neu4);

const old5 = `            {items.map((u) => (
              <UserRow key={String(u._id)} user={u} />
            ))}`;
const neu5 = `            {items.map((u) => (
              <UserRow key={String(u._id)} user={u} currentUserId={currentUser?.id || currentUser?._id} onDeleted={load} />
            ))}`;
if(!t.includes(old5)){ console.log('MISS5'); process.exit(1); }
t=t.replace(old5,neu5);

fs.writeFileSync(p,t,'utf8');
console.log('ok');
