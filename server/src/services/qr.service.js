const QRCode = require('qrcode');
const Service = require('../models/Service');
const Branch = require('../models/Branch');
const { AppError } = require('../utils/apiResponse');
const config = require('../config/environment');

/**
 * QR Code Engine
 * Generates high-density, print-ready QR codes for contactless virtual queue joining.
 *
 * Security (BUG-04): QR destination URLs are ALWAYS built from the trusted,
 * server-configured CLIENT_URL origin. Request headers (Origin/Referer) are
 * never consulted — an unauthenticated caller must not be able to mint a
 * printable QR that sends customers to an attacker-controlled look-alike.
 * Generation itself is authenticated and organization/branch scoped (see
 * routes/qr.routes.js and assertQrActorInScope below).
 */

const DEFAULT_QR_COLOR = '#0f172a';
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const getTrustedClientBaseUrl = () => {
  try {
    return new URL(config.CLIENT_URL || 'http://localhost:5173').origin;
  } catch (_) {
    return 'http://localhost:5173';
  }
};

/** Invalid stored branding colors must not crash generation (qrcode throws). */
const safeQrColor = (value) =>
  typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : DEFAULT_QR_COLOR;

/**
 * Resource-level authorization for QR generation. Fail closed:
 *  - platform super admins may generate for any organization;
 *  - otherwise the caller's resolved organization (membership org, falling
 *    back to the legacy User.organizationId in LEGACY mode) must match the
 *    resource's organization;
 *  - a branch-scoped membership must additionally contain the resource's
 *    branch (an absent/empty branch scope grants nothing).
 */
const assertQrActorInScope = (actor, organizationId, branchId) => {
  if (actor && actor.isPlatformAdmin) return;

  const actorOrgId = actor ? actor.organizationId : null;
  if (!actorOrgId || String(actorOrgId) !== String(organizationId)) {
    throw new AppError('You do not have access to this resource', 403);
  }

  const scope = actor.scope;
  if (scope && !scope.orgWide && !scope.platform) {
    const branches = Array.isArray(scope.branches) ? scope.branches.map(String) : [];
    if (branches.length === 0 || !branchId || !branches.includes(String(branchId))) {
      throw new AppError('You do not have access to this branch', 403);
    }
  }
};

const buildQrDataUrl = (targetUrl, org) =>
  QRCode.toDataURL(targetUrl, {
    errorCorrectionLevel: 'H',
    type: 'image/png',
    margin: 2,
    width: 400,
    color: {
      dark: safeQrColor(org?.branding?.primaryColor),
      light: '#ffffff',
    },
  });

const generateServiceQR = async (serviceId, actor = {}) => {
  const service = await Service.findById(serviceId).populate('organizationId', 'name slug branding');
  if (!service) {
    throw new AppError('Service not found', 404);
  }

  const org = service.organizationId;
  if (!org || !org._id || !org.slug) {
    throw new AppError('Service organization not found', 404);
  }

  assertQrActorInScope(actor, org._id, service.branchId);

  const targetUrl = `${getTrustedClientBaseUrl()}/join/${org.slug}/${service._id}`;
  const qrDataUrl = await buildQrDataUrl(targetUrl, org);

  return {
    targetUrl,
    qrDataUrl,
    service: {
      id: service._id,
      name: service.name,
      prefix: service.prefix,
    },
    organization: {
      name: org.name,
      slug: org.slug,
    },
  };
};

const generateBranchQR = async (branchId, actor = {}) => {
  const branch = await Branch.findById(branchId).populate('organizationId', 'name slug branding');
  if (!branch) {
    throw new AppError('Branch not found', 404);
  }

  const org = branch.organizationId;
  if (!org || !org._id || !org.slug) {
    throw new AppError('Branch organization not found', 404);
  }

  assertQrActorInScope(actor, org._id, branch._id);

  const targetUrl = `${getTrustedClientBaseUrl()}/org/${org.slug}/services?branchId=${branch._id}`;
  const qrDataUrl = await buildQrDataUrl(targetUrl, org);

  return {
    targetUrl,
    qrDataUrl,
    branch: {
      id: branch._id,
      name: branch.name,
      code: branch.code,
    },
    organization: {
      name: org.name,
      slug: org.slug,
    },
  };
};

module.exports = {
  generateServiceQR,
  generateBranchQR,
  getTrustedClientBaseUrl,
  assertQrActorInScope,
};
