const { param } = require('express-validator');

const serviceQrValidator = [
  param('serviceId').isMongoId().withMessage('Valid serviceId is required'),
];

const branchQrValidator = [
  param('branchId').isMongoId().withMessage('Valid branchId is required'),
];

module.exports = {
  serviceQrValidator,
  branchQrValidator,
};
