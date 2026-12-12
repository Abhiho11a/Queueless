const AuditLog = require('../models/AuditLog');

/**
 * Append-only audit service (Phase 2.3 §11).
 *
 * This is the ONLY way application code writes audit records. It is append-only
 * by construction: there are no update/delete methods, and the AuditLog model
 * is not exposed through any application API.
 *
 * The caller is responsible for passing only NON-sensitive metadata. This
 * service never inspects or logs passwords, tokens, JWTs or hashes.
 */

/**
 * Record an audit event.
 * @param {object} params
 * @param {string} params.actorId - authenticated actor
 * @param {string} [params.organizationId]
 * @param {string} [params.branchId]
 * @param {string} params.action - one of AUDIT_ACTIONS
 * @param {string} params.resourceType
 * @param {*} [params.resourceId]
 * @param {object} [params.metadata] - non-sensitive metadata only
 * @param {object} [params.session] - mongoose session (for transactional writes)
 * @returns {Promise<object>} created AuditLog doc
 */
async function recordAudit({
  actorId,
  organizationId = null,
  branchId = null,
  action,
  resourceType,
  resourceId = null,
  metadata = {},
  session = null,
}) {
  if (!actorId) {
    throw new Error('actorId is required for audit records');
  }
  if (!action) {
    throw new Error('action is required for audit records');
  }

  const doc = {
    actorId,
    organizationId,
    branchId,
    action,
    resourceType,
    resourceId,
    metadata,
  };

  if (session) {
    // eslint-disable-next-line no-use-before-define
    return AuditLog.create([doc], { session }).then((r) => r[0]);
  }
  return AuditLog.create(doc);
}

/**
 * Query organization-scoped audit records (read-only). Used only by internal
 * tooling/tests; there is no public API that exposes raw audit data.
 */
async function listOrganizationAudits(organizationId, { skip = 0, limit = 100 } = {}) {
  return AuditLog.find({ organizationId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

module.exports = {
  recordAudit,
  listOrganizationAudits,
};
