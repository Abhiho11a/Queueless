# QueueLess — Project Test Inventory

**Audit date:** 2026-12-13  
**Baseline commit:** `3ad4ca2`  
**Repository:** QueueLess (MERN stack)  
**Architecture:** Organization → Multiple Independent Counters → Assigned Counter Staff → Individual Live Queues

---

## 1. User Roles

| Role | Description | Primary Routes |
|------|-------------|----------------|
| `CUSTOMER` | Browse orgs, book tokens, track tickets, book appointments | `/org/:slug`, `/join/:slug`, `/ticket/:entryId`, `/customer/*` |
| `STAFF` | Call next, start/complete/skip service at assigned counter | `/staff/dashboard` |
| `ORGANIZATION_ADMIN` / `ORGANIZATION_OWNER` | Manage counters, staff, services, org settings | `/workspace/*`, `/admin/*` |
| `BRANCH_MANAGER` | Branch-scoped management | `/branch-workspace` |
| `SUPER_ADMIN` | Platform-wide: orgs, users, invitations, audits | `/super-admin/dashboard` |

---

## 2. Frontend Routes (React Router)

Source: `client/src/App.jsx`

| Path | Page/Component | Auth Required | Roles |
|------|---------------|---------------|-------|
| `/` | LandingPage | No | Public |
| `/directory` | OrganizationListPage | No | Public |
| `/org/:slug` | OrganizationDetailPage | No | Public |
| `/org/:slug/services` | ServiceSelectionPage | No | Public |
| `/org/:slug/services/:serviceId` | RapidJoinPage | No | Public |
| `/join/:slug` | RapidJoinPage | No | Public |
| `/join/:slug/:serviceId` | RapidJoinPage | No | Public |
| `/ticket/:entryId` | LiveTicketPage | No | Public |
| `/book/:slug/:serviceId` | BookAppointmentPage | No | Public |
| `/login` | LoginPage | No | Public |
| `/register` | RegisterPage | No | Public |
| `/invitations/accept` | InvitationAcceptPage | No | Public |
| `/auth/change-password` | PasswordChangePage | No | Public |
| `/super-admin/setup` | SuperAdminSetupPage | No | Public |
| `/unauthorized` | UnauthorizedPage | No | Public |
| `/customer/dashboard` | CustomerDashboardPage | Yes | CUSTOMER |
| `/customer/my-queue` | MyQueuePage | Yes | CUSTOMER |
| `/customer/history` | CustomerHistoryPage | Yes | CUSTOMER |
| `/customer/appointments` | CustomerAppointmentsPage | Yes | CUSTOMER |
| `/my-appointments` | CustomerAppointmentsPage | Yes | CUSTOMER |
| `/staff/dashboard` | StaffConsolePage | Yes | STAFF, ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/dashboard` | AdminDashboardPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/services` | ServiceManagementPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/counters` | CounterManagementPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/staff` | StaffManagementPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/qr` | QrDeskPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/settings` | OrganizationSettingsPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/admin/organization` | OrganizationSettingsPage | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| `/workspace` | OrgWorkspacePage (overview) | Yes | ORGANIZATION_ADMIN |
| `/workspace/operations` | OperationsSection | Yes | ORGANIZATION_ADMIN |
| `/workspace/manage` | ManageSection | Yes | ORGANIZATION_ADMIN |
| `/workspace/team` | TeamSection | Yes | ORGANIZATION_ADMIN |
| `/workspace/reports` | ReportsSection | Yes | ORGANIZATION_ADMIN |
| `/branch-workspace` | BranchManagerWorkspacePage | Yes | BRANCH_MANAGER |
| `/super-admin/dashboard` | SuperAdminDashboardPage | Yes | SUPER_ADMIN |
| `*` (fallback) | Navigate to `/` | — | All |

---

## 3. Backend API Routes (Express)

Base path: `/api`

### Health
| Method | Path | Controller | Auth | Public? |
|--------|------|-----------|------|---------|
| GET | `/health` | getHealth | No | Yes |
| GET | `/health/ready` | getReady | No | Yes |

### Auth
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| POST | `/auth/register` | register | No | Public |
| POST | `/auth/login` | login | No | Public |
| POST | `/auth/super-admin/activate` | activateSuperAdmin | No | Public |
| GET | `/auth/me` | getMe | Yes | All authenticated |
| PUT | `/auth/profile` | updateProfile | Yes | All authenticated |
| POST | `/auth/logout` | logout | Yes | All authenticated |
| POST | `/auth/reset-password` | resetPassword | No | Public |
| GET | `/auth/platform/stats` | getPlatformStats | Yes | SUPER_ADMIN |

### Organizations
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/organizations` | listOrganizations | No | Public |
| GET | `/organizations/slug/:slug` | getOrganizationBySlug | No | Public |
| GET | `/organizations/:id/branches` | listBranches | No | Public |
| POST | `/organizations` | createOrganization | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| GET | `/organizations/:id` | getOrganization | Yes | Org-scoped |
| PUT | `/organizations/:id` | updateOrganization | Yes | Org-scoped |
| POST | `/organizations/:id/branches` | createBranch | Yes | Org-scoped |
| PUT | `/organizations/:id/branches/:branchId` | updateBranch | Yes | Org-scoped |

### Hierarchy (Counters, Services, Departments)
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/hierarchy/public/:orgId/counters` | listCounters | No | Public |
| GET | `/hierarchy/public/counters/:counterId/live-stats` | getCounterLiveStats | No | Public |
| GET | `/hierarchy/public/services/:serviceId/live-stats` | getServiceLiveStats | No | Public |
| GET | `/hierarchy/public/:orgId/services` | listServices | No | Public |
| GET | `/hierarchy/public/:orgId/departments` | listDepartments | No | Public |
| POST | `/hierarchy/counters` | createCounter | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| GET | `/hierarchy/counters` | listCounters | Yes | Org-scoped |
| PUT | `/hierarchy/counters/:counterId` | updateCounter | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| PATCH | `/hierarchy/counters/:counterId/status` | updateCounterStatus | Yes | STAFF, ORGANIZATION_ADMIN, SUPER_ADMIN |
| DELETE | `/hierarchy/counters/:counterId` | deleteCounter | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| GET | `/hierarchy/branches` | listDepartmentBranches | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| POST | `/hierarchy/departments` | createDepartment | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| GET | `/hierarchy/departments` | listDepartments | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| POST | `/hierarchy/services` | createService | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| PATCH | `/hierarchy/services/:serviceId/appointment-settings` | updateServiceAppointmentSettings | Yes | ORGANIZATION_ADMIN, SUPER_ADMIN |
| GET | `/hierarchy/services` | listServices | Yes | Org-scoped |

### Queues
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| POST | `/queues/join` | joinQueue | Optional | Public/Customer |
| GET | `/queues/entries/:entryId/track` | trackEntry | Optional | Public/Customer |
| POST | `/queues/entries/:entryId/cancel` | cancelTicket | Optional | Public/Customer |
| POST | `/queues/entries/:entryId/complete` | completeTicket | Optional | Public/Customer |
| GET | `/queues/entries` | listQueueEntries | Yes | Staff/Admin |
| POST | `/queues/call-next` | callNext | Yes | STAFF, ORGANIZATION_ADMIN |
| POST | `/queues/start-service` | startService | Yes | STAFF, ORGANIZATION_ADMIN |
| POST | `/queues/complete-service` | completeService | Yes | STAFF, ORGANIZATION_ADMIN |
| POST | `/queues/skip-ticket` | skipTicket | Yes | STAFF, ORGANIZATION_ADMIN |
| GET | `/queues/stats` | getQueueStats | Yes | Staff/Admin |

### Appointments
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/appointments/slots` | getSlots | No | Public |
| POST | `/appointments/book` | bookAppointment | Yes | CUSTOMER |
| GET | `/appointments/my` | getMyAppointments | Yes | CUSTOMER |
| GET | `/appointments/my/:id` | getMyAppointment | Yes | CUSTOMER |
| POST | `/appointments/:id/check-in` | checkIn | Yes | CUSTOMER |
| PATCH | `/appointments/:id/cancel` | cancel | Yes | CUSTOMER |
| GET | `/appointments` | listAppointments | Yes | Staff/Admin |
| PATCH | `/appointments/:id` | updateAppointment | Yes | Staff/Admin |

### Staff
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/staff` | listStaff | Yes | Org-scoped |
| POST | `/staff` | createStaff | Yes | ORGANIZATION_ADMIN |
| DELETE | `/staff/:id` | deleteStaff | Yes | ORGANIZATION_ADMIN |

### Customer
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/customer/dashboard/stats` | getDashboardStats | Yes | CUSTOMER |
| GET | `/customer/dashboard/upcoming` | getUpcomingAppointments | Yes | CUSTOMER |
| GET | `/customer/active-queue` | getActiveQueue | Yes | CUSTOMER |

### Notifications
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/notifications` | getMyNotifications | Yes | All authenticated |
| PATCH | `/notifications/read-all` | markAllNotificationsRead | Yes | All authenticated |
| PATCH | `/notifications/:id/read` | markNotificationRead | Yes | All authenticated |
| DELETE | `/notifications/:id` | deleteNotification | Yes | All authenticated |

### Analytics
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/analytics/branch/:branchId/overview` | getBranchOverview | Yes | Org-scoped |

### QR
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/qr/:orgId` | generateQR | No | Public |
| GET | `/qr/counter/:counterId` | generateCounterQR | No | Public |

### Me (Workspace/Membership)
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/me/memberships` | listMemberships | Yes | All authenticated |
| POST | `/me/workspace` | selectWorkspace | Yes | All authenticated |
| GET | `/me/staff-branches` | getStaffBranches | Yes | STAFF, Org-scoped |

### Invitations
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| POST | `/invitations` | createInvitation | Yes | ORGANIZATION_ADMIN |
| POST | `/invitations/:id/resend` | resendInvitation | Yes | ORGANIZATION_ADMIN |
| POST | `/invitations/:id/revoke` | revokeInvitation | Yes | ORGANIZATION_ADMIN |
| GET | `/invitations` | listInvitations | Yes | ORGANIZATION_ADMIN |
| POST | `/invitations/:id/accept` | acceptInvitation | No | Public |

### Super Admin
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| POST | `/super-admin/organizations` | createOrganization | Yes | SUPER_ADMIN |
| GET | `/super-admin/overview` | overview | Yes | SUPER_ADMIN |
| GET | `/super-admin/organizations` | listOrganizations | Yes | SUPER_ADMIN |
| GET | `/super-admin/organizations/:id` | getOrganization | Yes | SUPER_ADMIN |
| DELETE | `/super-admin/organizations/:id` | deleteOrganization | Yes | SUPER_ADMIN |
| GET | `/super-admin/invitations` | listInvitations | Yes | SUPER_ADMIN |
| POST | `/super-admin/invitations/:id/resend` | resendInvitation | Yes | SUPER_ADMIN |
| POST | `/super-admin/invitations/:id/revoke` | revokeInvitation | Yes | SUPER_ADMIN |
| GET | `/super-admin/users` | listUsers | Yes | SUPER_ADMIN |
| GET | `/super-admin/users/:id` | getUser | Yes | SUPER_ADMIN |
| DELETE | `/super-admin/users/:id` | deleteUser | Yes | SUPER_ADMIN |
| GET | `/super-admin/audits` | listAudits | Yes | SUPER_ADMIN |

### Assignments
| Method | Path | Controller | Auth | Roles |
|--------|------|-----------|------|-------|
| GET | `/assignments` | listAssignments | Yes | Org-scoped |
| POST | `/assignments` | createAssignment | Yes | ORGANIZATION_ADMIN |
| PATCH | `/assignments/:id` | updateAssignment | Yes | ORGANIZATION_ADMIN |
| POST | `/assignments/:id/deactivate` | setAssignmentStatus | Yes | ORGANIZATION_ADMIN |
| POST | `/assignments/:id/reactivate` | setAssignmentStatus | Yes | ORGANIZATION_ADMIN |

---

## 4. Database Models

Source: `server/src/models/`

| Model | Key Fields | Indexes | Tenant-scoped? |
|-------|-----------|---------|----------------|
| `User` | name, email, password, role, phone, organizationId, assignedBranchId, status | email (unique) | Partial (orgId) |
| `Organization` | name, slug, industryType, settings, status | slug (unique) | — |
| `Branch` | organizationId, name, code, phone, address, operatingHours | organizationId | Yes |
| `Department` | organizationId, branchId, name, code | organizationId | Yes |
| `Service` | organizationId, branchId, departmentId, name, prefix, estimatedDurationMin, status | organizationId | Yes |
| `Counter` | organizationId, branchId, departmentId, name, category, description, counterNumber, supportedServiceIds, currentStaffId, currentServingEntryId, status, adminEmail, adminPasswordHash, queueConfiguration | organizationId, status, name (partial unique per org) | Yes |
| `OrganizationMembership` | userId, organizationId, role, status, branchIds, serviceIds, counterIds, managerScope, activatedAt | userId + organizationId | Yes |
| `BranchAssignment` | membershipId, organizationId, branchId, counterIds, status, assignedAt, validUntil | membershipId + branchId | Yes |
| `QueueEntry` | organizationId, branchId, serviceId, counterId, queueId, customerId, customerName, customerPhone, customerEmail, tokenNumber, sequenceNumber, date, entryType, status, calledAt, startedAt, completedAt, metrics | organizationId, counterId, date, status | Yes |
| `Queue` | serviceId, date, status, currentTokenNumber, lastIssuedTokenNumber, totalWaiting | serviceId + date | Yes |
| `Appointment` | organizationId, customerId, serviceId, branchId, date, timeSlot, status, ... | organizationId + date | Yes |
| `OrganizationInvitation` | organizationId, email, role, token, status, expiresAt | organizationId, token | Yes |
| `Notification` | userId, type, title, message, readAt, createdAt | userId | Yes |
| `AuditLog` | actorId, action, resourceType, resourceId, details, createdAt | — | Partial |
| `TokenSequence` | organizationId, date, lastSequence | organizationId + date | Yes |
| `SlotReservation` | serviceId, date, timeSlot, reservedCount | serviceId + date + timeSlot | Yes |

---

## 5. Socket.IO Events

Source: `server/src/sockets/queueEvents.js`, `appointmentEvents.js`, `presenceSocket.js`

### Queue Events (counter-first aggregate)
| Event | Direction | Payload | Rooms |
|-------|-----------|---------|-------|
| `queue:state_changed` | Server→Client | { counters: [...] } | `org:<id>`, `counter:<id>` |
| `queue:position_changed` | Server→Client | { entryId, position, ... } | `ticket:<entryId>` |
| `ticket:called` | Server→Client | { tokenNumber, ... } | `ticket:<entryId>`, `counter:<id>` |
| `ticket:started` | Server→Client | { tokenNumber, ... } | `ticket:<entryId>`, `counter:<id>` |
| `ticket:completed` | Server→Client | { tokenNumber, ... } | `ticket:<entryId>`, `counter:<id>` |
| `ticket:skipped` | Server→Client | { tokenNumber, ... } | `ticket:<entryId>`, `counter:<id>` |

### Presence Events
| Event | Direction | Payload | Rooms |
|-------|-----------|---------|-------|
| `presence:join` | Client→Server | { room } | Dynamic |
| `presence:leave` | Client→Server | { room } | Dynamic |
| `viewer_count` | Server→Client | { count, room } | Room subscribers |

### Appointment Events
| Event | Direction | Payload | Rooms |
|-------|-----------|---------|-------|
| `appointment:booked` | Server→Client | { appointment } | `org:<id>` |
| `appointment:checked_in` | Server→Client | { appointment } | `ticket:<entryId>` |

---

## 6. API Client Modules (Frontend)

Source: `client/src/api/`

| Module | Key Functions |
|--------|--------------|
| `client.js` | Axios instance, auth interceptor, workspace header injection |
| `auth.api.js` | login, register, logout, getMe, updateProfile |
| `organization.api.js` | getBySlug, listBranches, create |
| `orgWorkspace.api.js` | getMemberships, selectWorkspace, getCounters, createCounter, updateCounter, updateCounterStatus, deleteCounter, updateCounterConfiguration, updateCounterCapacity |
| `hierarchy.api.js` | getPublicCounters, getCounterLiveStats, getPublicServices, createCounter, updateCounterStatus |
| `queue.api.js` | joinQueue, trackEntry, cancelTicket, completeTicket, callNext, startService, completeService, skipTicket |
| `appointment.api.js` | bookAppointment, getSlots, getMyAppointments, cancelAppointment |
| `customer.api.js` | getDashboardStats, getActiveQueue |
| `notification.api.js` | getMyNotifications, markAsRead |
| `staff.api.js` | listStaff, createStaff, deleteStaff |
| `superAdmin.api.js` | listOrganizations, getOrganization, listUsers, listInvitations |
| `assignment.api.js` | list, create, update, deactivate, reactivate |
| `analytics.api.js` | getBranchOverview |
| `qr.api.js` | generateQR |
| `me.api.js` | getMemberships, selectWorkspace |

---

## 7. Context Providers (Frontend)

| Context | Purpose |
|---------|---------|
| `AuthContext` | JWT auth, user info, login/logout, role detection |
| `SocketContext` | Socket.IO connection, room join/leave, event listeners |
| `NotificationContext` | Notification polling, skip during mandatory password change |

---

## 8. Existing Automated Tests

### Backend (Node test runner, `server/tests/`)
49 test files covering: auth, queue, counters, organizations, appointments, sockets, security, RBAC, tenant isolation, deploy config, migrations, transactions, etc.

### E2E Browser (Playwright, `client/e2e/specs/`)
- `functional.e2e.spec.js` — Tenant/settings/services flows, logout
- `operations.e2e.spec.js` — Counters/services/assignments/staff-skip
- `queueless.e2e.spec.js` — Logout, leftover-ticket cleanup
- `customer-realtime.e2e.spec.js` — Real-time customer/staff flow
- `appointment-management.e2e.spec.js` — Appointment booking/staff check-in

### Frontend Lint
- `oxlint` (client) — exit 0, warnings only

### Build
- `vite build` (client) — production build with `NODE_ENV=production`, `VITE_API_URL`, `VITE_SOCKET_URL`

### Deployment Validation
- `npm run verify:deployment` (server) — validates env, MongoDB Atlas, JWT, CORS

---

## 9. Environment Configuration

| Variable | Where | Required In | Purpose |
|----------|-------|-------------|---------|
| `VITE_API_URL` | Netlify (client) | Production | Backend REST origin |
| `VITE_SOCKET_URL` | Netlify (client) | Production | Backend Socket.IO origin |
| `CLIENT_URL` | Render (server) | Production/Staging | Frontend origin for CORS/invitations |
| `CORS_ORIGIN` | Render (server) | Production/Staging | Allowed frontend origins |
| `MONGODB_URI` | Render (server) | Production/Staging | Atlas connection |
| `JWT_SECRET` | Render (server) | Production/Staging | 64+ char secret |
| `NODE_ENV` | Render/Netlify | All | Environment mode |
| `PORT` | Render (server) | All | HTTP listener port |
| `TRUST_PROXY` | Render (server) | Recommended | Proxy hop count |

---

## 10. Deployment Infrastructure

| Component | Platform | Config | Health Endpoint |
|-----------|----------|--------|-----------------|
| Frontend | Netlify | `client/netlify.toml` (base: `client`, build: `npm run build`, publish: `dist`, Node 22.12.0, SPA fallback) | N/A |
| Backend | Render | `npm start` → `node src/server.js` | `/api/health/ready` |
| Database | MongoDB Atlas | `MONGODB_URI` secret in Render | Via `/api/health/ready` |
| Real-time | Socket.IO on Render | Same service as Express, WSS via HTTPS | N/A |

---

## 11. Known Issues / Blockers (from prior audit)

| ID | Area | Severity | Description |
|----|------|----------|-------------|
| DEP-01 | Dependencies | Critical | `mongodb@6.20.0` via `mongoose@8.24.13` — 2 critical advisories requiring Mongoose 9 major upgrade |
| DEP-02 | Deployment | Blocker | Hosted Netlify/Render smoke testing not performed locally |
| BUILD-01 | Build | Low | Client main chunk >500 kB warning |
