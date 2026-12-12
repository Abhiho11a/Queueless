const { body, param } = require('express-validator');
const {
  MEMBERSHIP_ROLES,
  MANAGER_SCOPE,
} = require('../constants');

// Canonical organizational roles that may be invited via the membership path.
const INVITABLE_ROLES = [
  MEMBERSHIP_ROLES.ORGANIZATION_MANAGER,
  MEMBERSHIP_ROLES.BRANCH_MANAGER,
  MEMBERSHIP_ROLES.STAFF,
];

const createInvitationValidator = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .customSanitizer((v) => String(v || '').trim().toLowerCase()),
  body('intendedRole')
    .notEmpty()
    .withMessage('intendedRole is required')
    .isIn(INVITABLE_ROLES)
    .withMessage(`intendedRole must be one of: ${INVITABLE_ROLES.join(', ')}`),
  body('managerScope')
    .optional()
    .isIn(Object.values(MANAGER_SCOPE))
    .withMessage(`managerScope must be one of: ${Object.values(MANAGER_SCOPE).join(', ')}`),
  body('branchIds')
    .optional()
    .isArray()
    .withMessage('branchIds must be an array'),
  body('branchIds.*')
    .optional()
    .isMongoId()
    .withMessage('Each branchId must be a valid ObjectId'),
  body('serviceIds')
    .optional()
    .isArray()
    .withMessage('serviceIds must be an array'),
  body('serviceIds.*')
    .optional()
    .isMongoId()
    .withMessage('Each serviceId must be a valid ObjectId'),
  body('counterIds')
    .optional()
    .isArray()
    .withMessage('counterIds must be an array'),
  body('counterIds.*')
    .optional()
    .isMongoId()
    .withMessage('Each counterId must be a valid ObjectId'),
];

const acceptInvitationValidator = [
  body('token')
    .notEmpty()
    .withMessage('Token is required')
    .isLength({ min: 32 })
    .withMessage('Token is invalid'),
  body('registration.name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Name is required for new accounts')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('registration.password')
    .optional()
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters'),
];

const invitationIdValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid invitation ID'),
];

module.exports = {
  createInvitationValidator,
  acceptInvitationValidator,
  invitationIdValidator,
};
