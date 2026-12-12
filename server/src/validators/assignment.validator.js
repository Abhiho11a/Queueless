/**
 * Validators for BranchAssignment CRUD (Phase 2.6).
 * Matching the signed of the other validators in this project (express-validator).
 */
const { body, param } = require('express-validator');

const objectId = (value) => /^[0-9a-fA-F]{24}$/.test(value || '');

const createAssignmentValidator = [
  body('membershipId')
    .notEmpty().withMessage('membershipId is required')
    .custom(objectId).withMessage('membershipId must be a valid ObjectId'),
  body('branchId')
    .notEmpty().withMessage('branchId is required')
    .custom(objectId).withMessage('branchId must be a valid ObjectId'),
  body('serviceIds')
    .optional()
    .isArray().withMessage('serviceIds must be an array')
    .custom((arr) => (arr || []).every(objectId)).withMessage('serviceIds must contain valid ObjectIds'),
  body('counterIds')
    .optional()
    .isArray().withMessage('counterIds must be an array')
    .custom((arr) => (arr || []).every(objectId)).withMessage('counterIds must contain valid ObjectIds'),
  body('validFrom').optional().isISO8601().withMessage('validFrom must be a valid date'),
  body('validUntil').optional().isISO8601().withMessage('validUntil must be a valid date'),
];

const updateAssignmentValidator = [
  param('id').custom(objectId).withMessage('assignment id must be a valid ObjectId'),
  body('serviceIds')
    .optional()
    .isArray().withMessage('serviceIds must be an array')
    .custom((arr) => (arr || []).every(objectId)).withMessage('serviceIds must contain valid ObjectIds'),
  body('counterIds')
    .optional()
    .isArray().withMessage('counterIds must be an array')
    .custom((arr) => (arr || []).every(objectId)).withMessage('counterIds must contain valid ObjectIds'),
  body('validFrom').optional({ nullable: true }).isISO8601().withMessage('validFrom must be a valid date'),
  body('validUntil').optional({ nullable: true }).isISO8601().withMessage('validUntil must be a valid date'),
];

module.exports = {
  createAssignmentValidator,
  updateAssignmentValidator,
};
