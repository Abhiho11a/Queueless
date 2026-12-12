const { body, query, param } = require('express-validator');

const getSlotsValidator = [
  query('serviceId')
    .isMongoId()
    .withMessage('Valid serviceId is required'),
  query('date')
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Date must be in YYYY-MM-DD format'),
];

const validateCalendarDate = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value;
};

const bookAppointmentValidator = [
  body('serviceId')
    .isMongoId()
    .withMessage('Valid serviceId is required'),
  body('appointmentDate')
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('Date must be in YYYY-MM-DD format')
    .bail()
    .custom(validateCalendarDate)
    .withMessage('Appointment date must be a valid calendar date.'),
  body('startTime')
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    .withMessage('Start time must be in HH:mm format'),
  body('endTime')
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    .withMessage('End time must be in HH:mm format'),
  body('customerName')
    .trim()
    .notEmpty()
    .withMessage('Customer name is required'),
  body('customerPhone')
    .trim()
    .notEmpty()
    .withMessage('Customer phone number is required'),
  body('notes')
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage('Appointment notes cannot exceed 500 characters.'),
];

const appointmentIdValidator = [
  param('id').isMongoId().withMessage('Valid appointment ID is required.'),
];

const deskAppointmentsValidator = [
  query('date')
    .optional()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .bail()
    .custom(validateCalendarDate)
    .withMessage('Date must be a valid YYYY-MM-DD calendar date.'),
  query('serviceId').optional().isMongoId().withMessage('Valid serviceId is required.'),
  query('branchId').optional().isMongoId().withMessage('Valid branchId is required.'),
  query('status')
    .optional()
    .isIn(['BOOKED', 'CONFIRMED', 'CHECKED_IN', 'IN_QUEUE', 'COMPLETED', 'CANCELLED', 'NO_SHOW'])
    .withMessage('Invalid appointment status.'),
];

module.exports = {
  getSlotsValidator,
  bookAppointmentValidator,
  appointmentIdValidator,
  deskAppointmentsValidator,
};
