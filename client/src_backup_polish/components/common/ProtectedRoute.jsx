import React, { useState, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Loader2 } from 'lucide-react';
import { loadActiveMemberships, isPlatformAdmin, hasAllowedMembership } from '../../utils/workspaceResolver';

/**
 * ProtectedRoute — wraps children and restricts access.
 *
 * Authorization is evaluated as an OR across the three independent gates:
 *   - `allowedRoles` (legacy User.role values) — migration-window fallback
 *   - `allowedMembershipRoles` (active OrganizationMembership roles)
 *   - `platformAdminOnly` (platformRole/legacy SUPER_ADMIN)
 *
 * If a route passes ANY configured gate it is authorized. This mirrors the
 * backend's migration-window behavior and never locks out legacy accounts.
 *
 * @param {object} props
 * @param {string[]} [props.allowedRoles] - legacy roles allowed
 * @param {string[]} [props.allowedMembershipRoles] - active membership roles allowed
 * @param {boolean} [props.platformAdminOnly] - only Super Admin allowed
 */
export default function ProtectedRoute({
  allowedRoles,
  allowedMembershipRoles,
  platformAdminOnly,
  children,
}) {
  const { user, token, loading, isAuthenticated } = useAuth();
  const location = useLocation();
  const [membershipResult, setMembershipResult] = useState({ key: null, memberships: null });

  const needsMembership = !!(allowedMembershipRoles && allowedMembershipRoles.length);
  const needsPlatform = !!platformAdminOnly;
  const membershipKey = `${user?._id || ''}:${token || ''}`;

  useEffect(() => {
    if (!needsMembership) return undefined;
    let active = true;
    loadActiveMemberships()
      .then((memberships) => {
        if (active) setMembershipResult({ key: membershipKey, memberships });
      })
      .catch(() => {
        if (active) setMembershipResult({ key: membershipKey, memberships: [] });
      });
    return () => {
      active = false;
    };
  }, [needsMembership, membershipKey]);

  const memberships = needsMembership
    ? membershipResult.key === membershipKey
      ? membershipResult.memberships
      : null
    : [];

  if (loading || (needsMembership && memberships === null)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-primary">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
          <p className="text-sm text-text-muted font-medium">Verifying your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.mustChangePassword && location.pathname !== '/auth/change-password') {
    return <Navigate to="/auth/change-password" replace />;
  }

  // Gate 1: platform admin
  if (needsPlatform && !isPlatformAdmin(user)) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (needsMembership) {
    // Membership-protected workspace: an ACTIVE membership whose role is
    // explicitly allowed is REQUIRED. A legacy `user.role` never substitutes
    // for an absent, inactive, or mismatched membership.
    const membershipOk = hasAllowedMembership(memberships, allowedMembershipRoles);
    if (!membershipOk) {
      return <Navigate to="/unauthorized" replace />;
    }
    return children;
  }

  // Non-membership route: legacy role fallback is permitted.
  const legacyOk = !allowedRoles || allowedRoles.includes(user.role);
  if (!legacyOk) {
    return <Navigate to="/unauthorized" replace />;
  }
  return children;
}
