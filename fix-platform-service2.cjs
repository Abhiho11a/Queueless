const fs=require('fs');
let t=fs.readFileSync('server/src/services/platform.service.js','utf8');

const old = "const AuditLog = require('../models/AuditLog');\nconst invitationService = require('./invitation.service');";
if(!t.includes(old)){ console.log('MISS import'); process.exit(1); }
t = t.replace(old, "const AuditLog = require('../models/AuditLog');\nconst Notification = require('../models/Notification');\nconst invitationService = require('./invitation.service');");

const marker = `/**
 * Hard-delete an organization and ALL of its tenant data (BUG-16):`;
if(!t.includes(marker)){ console.log('MISS marker'); process.exit(1); }

const add = `/**
 * Delete a platform user (Super Admin action).
 * Safety guards:
 * - cannot delete yourself
 * - cannot delete SUPER_ADMIN accounts
 * - cannot delete users referenced by audit/queue/appointment records (preserves integrity)
 * Cleans up memberships, branch assignments, notifications and reassigns invitations
 * created by the user to the acting admin.
 */
async function deleteUser(userId, adminUser) {
  if (!isValidId(userId)) {
    throw new AppError('User not found', 404);
  }
  if (String(userId) === String(adminUser._id)) {
    throw new AppError('You cannot delete your own account', 400);
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  if (User.isPlatformAdmin(user)) {
    throw new AppError('Super admin accounts cannot be deleted', 400);
  }

  const [appointmentCount, queueEntryCount, auditCount] = await Promise.all([
    Appointment.countDocuments({ customerId: user._id }),
    QueueEntry.countDocuments({ customerId: user._id }),
    AuditLog.countDocuments({ actorId: user._id }),
  ]);

  if (appointmentCount > 0 || queueEntryCount > 0 || auditCount > 0) {
    throw new AppError(
      'Cannot delete this user because they have existing activity records (appointments, queue entries, or audit logs). Suspend the account instead.',
      409
    );
  }

  await withTransaction(async (session) => {
    await Promise.all([
      OrganizationMembership.deleteMany({ userId: user._id }, { session }),
      BranchAssignment.deleteMany({ userId: user._id }, { session }),
      Notification.deleteMany({ userId: user._id }, { session }),
      OrganizationInvitation.updateMany(
        { invitedBy: user._id },
        { $set: { invitedBy: adminUser._id } },
        { session }
      ),
    ]);

    await User.findByIdAndDelete(user._id, { session });

    await auditService.recordAudit({
      actorId: adminUser._id,
      organizationId: null,
      action: AUDIT_ACTIONS.USER_DELETED,
      resourceType: 'User',
      resourceId: user._id,
      metadata: { name: user.name, email: user.email, platformRole: user.platformRole, role: user.role },
      session,
    });
  });

  return { deleted: true, userId: user._id };
}

`;
t = t.replace(marker, add + marker);

const oldExport = `module.exports = {
  getOverview,
  listOrganizations,
  getOrganizationDetail,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUserDetail,
  listAudits,
  deleteOrganization,
};`;
const newExport = `module.exports = {
  getOverview,
  listOrganizations,
  getOrganizationDetail,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  listUsers,
  getUserDetail,
  listAudits,
  deleteOrganization,
  deleteUser,
};`;
if(!t.includes(oldExport)){ console.log('MISS export'); process.exit(1); }
t=t.replace(oldExport,newExport);

fs.writeFileSync('server/src/services/platform.service.js',t,'utf8');
console.log('ok');
