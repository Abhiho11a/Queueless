const { body, param } = require('express-validator');

const joinQueueValidator = [
  // Counter-wise booking (simplified architecture): either counterId or
  // serviceId (legacy) must be provided. Enforced by a custom check below.
  body('serviceId')
    .optional()
    .isMongoId()
    .withMessage('Valid serviceId is required'),
  body('counterId')
    .optional()
    .isMongoId()
    .withMessage('Valid counterId is required'),
  body('organizationId')
    .optional()
    .isMongoId()
    .withMessage('Valid organizationId is required'),
  body().custom((_, { req }) => {
    if (!req.body.serviceId && !req.body.counterId) {
      throw new Error('Either serviceId or counterId is required');
    }
    return true;
  }),
  body('customerName')
    .trim()
    .notEmpty()
    .withMessage('Customer name is required')
    .isLength({ max: 100 }),
  body('customerPhone')
    .optional()
    .trim(),
  body('customerEmail')
    .optional()
    .trim(),
];

const callNextValidator = [
  body('counterId')
    .isMongoId()
    .withMessage('Valid counterId is required'),
];

const updateStatusValidator = [
  param('entryId')
    .isMongoId()
    .withMessage('Valid entryId is required'),
  body('status')
    .trim()
    .notEmpty()
    .withMessage('Target status is required')
    .isIn(['IN_SERVICE', 'COMPLETED', 'SKIPPED', 'NO_SHOW', 'CANCELLED', 'WAITING'])
    .withMessage('Invalid status transition'),
];

module.exports = {
  joinQueueValidator,
  callNextValidator,
  updateStatusValidator,
};
