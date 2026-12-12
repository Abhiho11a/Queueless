const mongoose = require('mongoose');

/**
 * AuditLog — append-only audit trail (Phase 2.3 §11).
 *
 * Records membership, role, invitation, scope, and organization-lifecycle
 * changes. Rules:
 *  - Append-only: no update/delete routes exist. Application code only ever
 *    creates records (audit.service.js exposes a single `recordAudit`).
 *  - Never stores passwords, raw invitation tokens, JWTs, or token hashes.
 *  - No TTL/purge until the audit-retention policy is approved (D12.2).
 */

const auditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    action: {
      type: String,
      required: true,
      index: true,
    },
    resourceType: {
      type: String,
      required: true,
    },
    resourceId: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

// Common query pattern: organization-scoped audit trail, newest first.
auditLogSchema.index({ organizationId: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
