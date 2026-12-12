const { body } = require('express-validator');
const { INDUSTRY_TYPES } = require('../models/Organization');

const createOrganizationWithOwnerValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Organization name is required')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('slug')
    .optional()
    .trim()
    .matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .withMessage('Slug must be lowercase letters, numbers and hyphens'),
  body('industryType')
    .optional()
    .isIn(INDUSTRY_TYPES)
    .withMessage(`Industry type must be one of: ${INDUSTRY_TYPES.join(', ')}`),
  body('ownerEmail')
    .trim()
    .notEmpty()
    .withMessage('Owner email is required')
    .isEmail()
    .withMessage('Please provide a valid owner email')
    .customSanitizer((v) => String(v || '').trim().toLowerCase()),
  body('ownerName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Owner name cannot be empty')
    .isLength({ max: 100 }),
];

module.exports = {
  createOrganizationWithOwnerValidator,
};
