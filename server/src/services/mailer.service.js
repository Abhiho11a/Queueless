const config = require('../config/environment');
const nodemailer = require('nodemailer');

/**
 * Mailer abstraction (Phase 2.0 D7 / Phase 2.3 §10).
 *
 * Wires a configurable production SMTP transport through nodemailer when
 * provider credentials are supplied via environment variables/secrets. It
 * reports delivery outcomes accurately and NEVER fabricates a "sent" result.
 * It also owns the development-only invitation preview.
 *
 * Security rules:
 *  - Credentials come only from environment/secret management (never hardcoded
 *    and never logged).
 *  - Production: a raw invitation token NEVER appears in any response or log.
 *  - The secure invitation link embeds the short-lived raw token ONLY inside
 *    the email body itself; it is never persisted or returned.
 *  - Development: an explicit env flag (default on for non-production) may
 *    expose a preview URL carrying the raw token for manual testing only.
 */

function isDeliveryConfigured() {
  // A provider is "configured" only when we actually have transport details
  // (host + provider + authenticated user + credential).
  return Boolean(
    config.SMTP_HOST &&
    config.MAILER_PROVIDER &&
    config.SMTP_USER &&
    config.SMTP_PASS
  );
}

/**
 * Build the invitation email message (recipient, subject, secure HTML link).
 * Exported separately so tests can assert message construction without sending.
 */
function escapeHtml(value) {
  if (typeof value !== 'string') return String(value);
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function buildInvitationEmail({ invitation, token }) {
  const acceptUrl = `${config.CLIENT_URL}/invitations/accept?invitation=${invitation._id}&token=${encodeURIComponent(token)}`;
  const orgName = (invitation.organizationId && invitation.organizationId.name) || 'your organization';
  const safeOrgName = escapeHtml(orgName);
  return {
    to: invitation.email,
    subject: `You are invited to join ${safeOrgName} on QueueLess`,
    html: `<p>You have been invited to join <strong>${safeOrgName}</strong> on QueueLess.</p>\n<p>Use the link below to accept your invitation (this link expires):</p>\n<p><a href="${acceptUrl}">Accept invitation</a></p>`,
  };
}

function buildTransport() {
  return nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
  });
}

/**
 * Deliver an invitation.
 * @param {object} params
 * @param {object} params.invitation - OrganizationInvitation doc
 * @param {string} params.token - RAW token (only used inside the secure email
 *                                link / dev preview; never persisted or logged)
 * @param {object} [transportOverride] - optional injected transport (tests use
 *                                a mocked transport so no real email is sent)
 * @returns {Promise<{delivered: boolean, status: string, previewUrl?: string}>}
 */
async function deliverInvitation({ invitation, token }, transportOverride) {
  // Production and staging use the real configurable SMTP transport.
  if (config.isProduction || config.isStaging) {
    if (!isDeliveryConfigured()) {
      return {
        delivered: false,
        status: 'DELIVERY_NOT_CONFIGURED',
      };
    }
    try {
      const transport = transportOverride || buildTransport();
      const message = buildInvitationEmail({ invitation, token });
      const info = await transport.sendMail({
        from: config.SMTP_FROM || config.SMTP_USER,
        ...message,
      });
      // Never log the raw token. Only the outcome + id.
      console.log(`[Mailer] Invitation delivered to ${invitation.email} (messageId=${info.messageId || 'n/a'})`);
      return {
        delivered: true,
        status: 'SENT',
        messageId: info.messageId,
      };
    } catch (error) {
      // Report the failure accurately; never expose the raw token or upstream
      // SMTP details to the client (L-07).
      console.error(`[Mailer] Delivery failed to ${invitation.email}: ${error.message}`);
      return {
        delivered: false,
        status: 'DELIVERY_FAILED',
        note: 'Email delivery failed. Please contact support.',
      };
    }
  }

  // Development preview (explicitly flagged, never in production).
  if (config.INVITATION_PREVIEW_ENABLED) {
    const previewUrl = `${config.CLIENT_URL}/invitations/accept?invitation=${invitation._id}&token=${encodeURIComponent(token)}`;
    return {
      delivered: false,
      status: 'PREVIEW_ONLY',
      previewUrl,
    };
  }

  return {
    delivered: false,
    status: 'DELIVERY_NOT_CONFIGURED',
  };
}

module.exports = {
  isDeliveryConfigured,
  buildInvitationEmail,
  deliverInvitation,
};
