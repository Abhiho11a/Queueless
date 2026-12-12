import React, { lazy, Suspense } from 'react';
import LandingPage from './pages/public/LandingPage';
import { BrowserRouter, Routes, Route, Navigate, useOutletContext } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { NotificationProvider } from './context/NotificationContext';
import AuthLayout from './layouts/AuthLayout';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import SuperAdminSetupPage from './pages/auth/SuperAdminSetupPage';
import InvitationAcceptPage from './pages/auth/InvitationAcceptPage';
import PasswordChangePage from './pages/auth/PasswordChangePage';
import UnauthorizedPage from './pages/auth/UnauthorizedPage';
import ProtectedRoute from './components/common/ProtectedRoute';
import OrganizationListPage from './pages/customer/OrganizationListPage';
import OrganizationDetailPage from './pages/customer/OrganizationDetailPage';
const OrganizationSettingsPage = lazy(() => import('./pages/admin/OrganizationSettingsPage'));
const ServiceManagementPage = lazy(() => import('./pages/admin/ServiceManagementPage'));
const CounterManagementPage = lazy(() => import('./pages/admin/CounterManagementPage'));
import ServiceSelectionPage from './pages/customer/ServiceSelectionPage';
const StaffConsolePage = lazy(() => import('./pages/staff/StaffConsolePage'));
import LiveTicketPage from './pages/customer/LiveTicketPage';
import RapidJoinPage from './pages/customer/RapidJoinPage';
import BookAppointmentPage from './pages/customer/BookAppointmentPage';
const CustomerAppointmentsPage = lazy(() => import('./pages/customer/CustomerAppointmentsPage'));
import CustomerLayout from './layouts/CustomerLayout';
import MyQueuePage from './pages/customer/MyQueuePage';
import CustomerHistoryPage from './pages/customer/CustomerHistoryPage';
const SuperAdminDashboardPage = lazy(() => import('./pages/superadmin/SuperAdminDashboardPage'));
const OrgWorkspacePage = lazy(() => import('./pages/orgworkspace/OrgWorkspacePage'));
const BranchManagerWorkspacePage = lazy(() => import('./pages/branchmanager/BranchManagerWorkspacePage'));

const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const CustomerDashboardPage = lazy(() => import('./pages/customer/CustomerDashboardPage'));
const StaffManagementPage = lazy(() => import('./pages/admin/StaffManagementPage'));
const OrganizationAdminLayout = lazy(() => import('./components/layout/OrganizationAdminLayout'));
const QrDeskPage = lazy(() => import('./pages/admin/QrDeskPage'));
const OverviewSection = lazy(() => import('./pages/orgworkspace/OverviewSection'));
const OperationsSection = lazy(() => import('./pages/orgworkspace/OperationsSection'));
const ManageSection = lazy(() => import('./pages/orgworkspace/ManageSection'));
const TeamSection = lazy(() => import('./pages/orgworkspace/TeamSection'));
const ReportsSection = lazy(() => import('./pages/orgworkspace/ReportsSection'));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <NotificationProvider>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center bg-bg-primary">
                <div className="w-8 h-8 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
              </div>
            }
          >
          <Routes>
            {/* Public Discovery & Ticket Tracking Routes */}
            <Route path="/directory" element={<OrganizationListPage />} />
            <Route path="/org/:slug" element={<OrganizationDetailPage />} />
            <Route path="/org/:slug/services" element={<ServiceSelectionPage />} />
            <Route path="/ticket/:entryId" element={<LiveTicketPage />} />
            <Route path="/join/:slug/:serviceId" element={<RapidJoinPage />} />
            <Route path="/join/:slug" element={<RapidJoinPage />} />
            <Route path="/org/:slug/services/:serviceId" element={<RapidJoinPage />} />


            <Route path="/book/:slug/:serviceId" element={<BookAppointmentPage />} />
            <Route
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']}>
                  <CustomerLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/my-appointments" element={<CustomerAppointmentsPage />} />
              <Route path="/customer/appointments" element={<CustomerAppointmentsPage />} />
              <Route path="/customer/dashboard" element={<CustomerDashboardPage />} />
              <Route path="/customer/my-queue" element={<MyQueuePage />} />
              <Route path="/customer/history" element={<CustomerHistoryPage />} />
            </Route>

            {/* Public Auth Routes */}
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/invitations/accept" element={<InvitationAcceptPage />} />
              <Route path="/auth/change-password" element={<PasswordChangePage />} />
              <Route path="/super-admin/setup" element={<SuperAdminSetupPage />} />
            </Route>

            <Route path="/unauthorized" element={<UnauthorizedPage />} />


            {/* Staff Workspace */}
            <Route
              path="/staff/dashboard"
              element={
                <ProtectedRoute
                  allowedRoles={['STAFF', 'ORGANIZATION_ADMIN', 'SUPER_ADMIN']}
                  allowedMembershipRoles={['STAFF', 'ORGANIZATION_OWNER', 'ORGANIZATION_MANAGER']}
                >
                  <StaffConsolePage />
                </ProtectedRoute>
              }
            />

            {/* Org Admin Workspace with Unified Navigation Shell */}
            <Route
              element={
                <ProtectedRoute allowedRoles={['ORGANIZATION_ADMIN', 'SUPER_ADMIN']}>
                  <OrganizationAdminLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/services" element={<ServiceManagementPage />} />
              <Route path="/admin/counters" element={<CounterManagementPage />} />
              <Route path="/admin/staff" element={<StaffManagementPage />} />
              <Route path="/admin/qr" element={<QrDeskPage />} />
              <Route path="/admin/settings" element={<OrganizationSettingsPage />} />
              <Route path="/admin/organization" element={<OrganizationSettingsPage />} />
            </Route>


            {/* Super Admin Workspace */}
            <Route
              path="/super-admin/dashboard"
              element={
                <ProtectedRoute
                  allowedRoles={['SUPER_ADMIN']}
                  platformAdminOnly
                >
                  <SuperAdminDashboardPage />
                </ProtectedRoute>
              }
            />

            {/* Organization Owner / Manager Workspace (membership-gated) */}
            <Route
              path="/workspace"
              element={
                <ProtectedRoute
                  allowedRoles={['ORGANIZATION_ADMIN']}
                  allowedMembershipRoles={['ORGANIZATION_OWNER', 'ORGANIZATION_MANAGER']}
                >
                  <OrgWorkspacePage />
                </ProtectedRoute>
              }
            >
              <Route index element={<WorkspaceSection section="overview" />} />
              <Route path="operations" element={<WorkspaceSection section="operations" />} />
              <Route path="manage" element={<WorkspaceSection section="manage" />} />
              <Route path="team" element={<WorkspaceSection section="team" />} />
              <Route path="reports" element={<WorkspaceSection section="reports" />} />
            </Route>

            {/* Branch Manager Workspace (membership-gated) */}
            <Route
              path="/branch-workspace"
              element={
                <ProtectedRoute allowedMembershipRoles={['BRANCH_MANAGER']}>
                  <BranchManagerWorkspacePage />
                </ProtectedRoute>
              }
            />

            {/* Public landing */}
            <Route path="/" element={<LandingPage />} />

            {/* Default Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
          </NotificationProvider>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

function WorkspaceSection({ section }) {
  const { org, role } = useOutletContext();
  const components = { overview: OverviewSection, operations: OperationsSection, manage: ManageSection, team: TeamSection, reports: ReportsSection };
  const Page = components[section];
  return <Page org={org} role={role} />;
}
