const { generateServiceQR, generateBranchQR } = require('../services/qr.service');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * Resolve the QR actor context from the authenticated request. The service
 * layer re-checks organization/branch ownership against the actual resource,
 * so this only carries identity — never a client-claimed organization.
 * Request headers are intentionally not forwarded (see qr.service.js).
 */
const resolveQrActor = (req) => ({
  organizationId:
    (req.membership && req.membership.organizationId
      ? String(req.membership.organizationId)
      : null) ||
    (req.user && req.user.organizationId ? String(req.user.organizationId) : null),
  scope: req.scope || null,
  isPlatformAdmin: Boolean(
    req.user && (req.user.platformRole === 'SUPER_ADMIN' || req.user.role === 'SUPER_ADMIN')
  ),
});

/**
 * GET /api/qr/service/:serviceId
 * Generate printable QR code for a specific service desk
 */
const getServiceQR = async (req, res, next) => {
  try {
    const { serviceId } = req.params;
    const result = await generateServiceQR(serviceId, resolveQrActor(req));
    return ApiResponse.success(res, 200, 'Service QR code generated successfully', result);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/qr/branch/:branchId
 * Generate printable QR code for an entire branch / location
 */
const getBranchQR = async (req, res, next) => {
  try {
    const { branchId } = req.params;
    const result = await generateBranchQR(branchId, resolveQrActor(req));
    return ApiResponse.success(res, 200, 'Branch QR code generated successfully', result);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getServiceQR,
  getBranchQR,
};
