const { body } = require('express-validator');
const { INDUSTRY_TYPES } = require('../models/Organization');

const MIN_PASSWORD_LENGTH = 8;

const provisionOrganizationWithAdminValidator = [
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
  body('adminName')
    .trim()
    .notEmpty()
    .withMessage('Admin full name is required')
    .isLength({ max: 100 })
    .withMessage('Admin name cannot exceed 100 characters'),
  body('adminEmail')
    .trim()
    .notEmpty()
    .withMessage('Admin email is required')
    .isEmail()
    .withMessage('Please provide a valid admin email')
    .customSanitizer((v) => String(v || '').trim().toLowerCase()),
  body('adminPassword')
    .notEmpty()
    .withMessage('Initial password is required')
    .isLength({ min: MIN_PASSWORD_LENGTH })
    .withMessage(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
    .withMessage('Password must include at least one letter and one number'),
];

module.exports = {
  provisionOrganizationWithAdminValidator,
};
