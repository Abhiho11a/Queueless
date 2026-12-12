const { body, param, query } = require('express-validator');
const { INDUSTRY_TYPES } = require('../models/Organization');
const { isValidTimeZone } = require('../utils/operationalTime');

const isValidOperatingHours = (hours) => {
  if (!Array.isArray(hours) || hours.length !== 7) return false;
  const days = new Set();
  return hours.every((day) => {
    if (!Number.isInteger(day.dayOfWeek) || day.dayOfWeek < 0 || day.dayOfWeek > 6 || days.has(day.dayOfWeek)) {
      return false;
    }
    days.add(day.dayOfWeek);
    if (typeof day.isOpen !== 'boolean') return false;
    const validTime = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    if (!validTime(day.openTime) || !validTime(day.closeTime)) return false;
    return !day.isOpen || day.openTime < day.closeTime;
  });
};

const listOrganizationsValidator = [
  query('search')
    .optional()
    .isString()
    .withMessage('search must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search cannot exceed 100 characters'),
  query('industry')
    .optional()
    .isString()
    .withMessage('industry must be a string'),
  query('page')
    .optional()
    .isString()
    .withMessage('page must be a string'),
  query('limit')
    .optional()
    .isString()
    .withMessage('limit must be a string'),
];

const createOrganizationValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Organization name is required')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('industryType')
    .optional()
    .isIn(INDUSTRY_TYPES)
    .withMessage(`Industry type must be one of: ${INDUSTRY_TYPES.join(', ')}`),
  body('logoUrl')
    .optional()
    .isURL()
    .withMessage('Logo URL must be a valid URL'),
];

const updateOrganizationValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid organization ID'),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Organization name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('industryType')
    .optional()
    .isIn(INDUSTRY_TYPES)
    .withMessage(`Industry type must be one of: ${INDUSTRY_TYPES.join(', ')}`),
  body('settings.allowWalkIns')
    .optional()
    .isBoolean()
    .withMessage('allowWalkIns must be a boolean'),
  body('settings.allowAppointments')
    .optional()
    .isBoolean()
    .withMessage('allowAppointments must be a boolean'),
  body('settings.maxAdvanceBookingDays')
    .optional()
    .isInt({ min: 1, max: 30 })
    .withMessage('maxAdvanceBookingDays must be between 1 and 30'),
];

const createBranchValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Branch name is required')
    .isLength({ max: 100 }),
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Branch code is required')
    .isLength({ min: 2, max: 10 })
    .withMessage('Branch code must be 2-10 characters'),
  body('phone')
    .optional()
    .trim(),
  body('operatingHours')
    .optional()
    .custom(isValidOperatingHours)
    .withMessage('operatingHours must define each weekday once with valid 24-hour times.'),
  body('timezone')
    .optional()
    .trim()
    .custom((value) => isValidTimeZone(value))
    .withMessage('timezone must be a valid IANA timezone (e.g. Asia/Kolkata)'),
];

const updateBranchValidator = [
  param('id')
    .isMongoId()
    .withMessage('Invalid branch ID'),
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Branch name cannot be empty'),
  body('code')
    .optional()
    .trim()
    .isLength({ min: 2, max: 10 })
    .withMessage('Branch code must be 2-10 characters'),
  body('operatingHours')
    .optional()
    .custom(isValidOperatingHours)
    .withMessage('operatingHours must define each weekday once with valid 24-hour times.'),
  body('timezone')
    .optional()
    .trim()
    .custom((value) => isValidTimeZone(value))
    .withMessage('timezone must be a valid IANA timezone (e.g. Asia/Kolkata)'),
];

module.exports = {
  createOrganizationValidator,
  listOrganizationsValidator,
  updateOrganizationValidator,
  createBranchValidator,
  updateBranchValidator,
};
