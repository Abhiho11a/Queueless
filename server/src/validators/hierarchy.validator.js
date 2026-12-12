const { body, param } = require('express-validator');

const createDepartmentValidator = [
  body('branchId')
    .isMongoId()
    .withMessage('Valid branchId is required'),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Department name is required')
    .isLength({ max: 100 })
    .withMessage('Name cannot exceed 100 characters'),
  body('code')
    .trim()
    .notEmpty()
    .withMessage('Department code is required')
    .isLength({ min: 2, max: 10 })
    .withMessage('Code must be 2-10 characters'),
];

const createServiceValidator = [
  body('branchId')
    .isMongoId()
    .withMessage('Valid branchId is required'),
  body('departmentId')
    .isMongoId()
    .withMessage('Valid departmentId is required'),
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Service name is required')
    .isLength({ max: 100 }),
  body('prefix')
    .trim()
    .notEmpty()
    .withMessage('Token prefix is required')
    .isLength({ min: 1, max: 6 })
    .withMessage('Prefix must be 1-6 characters'),
  body('estimatedDurationMin')
    .optional()
    .isInt({ min: 1, max: 240 })
    .withMessage('Estimated duration must be between 1 and 240 minutes'),
  body('slotCapacity')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Slot capacity must be an integer between 1 and 100'),
  body('bufferTimeMin')
    .optional()
    .isInt({ min: 0, max: 240 })
    .withMessage('Buffer time must be between 0 and 240 minutes'),
  body('allowAppointments')
    .optional()
    .isBoolean()
    .withMessage('allowAppointments must be a boolean'),
  body('minBookingLeadTimeMin')
    .optional()
    .isInt({ min: 0, max: 10080 })
    .withMessage('Minimum booking lead time must be between 0 and 10080 minutes'),
  body('cancellationCutoffMin')
    .optional()
    .isInt({ min: 0, max: 10080 })
    .withMessage('Cancellation cutoff must be between 0 and 10080 minutes'),
];

const updateServiceAppointmentSettingsValidator = [
  param('serviceId').isMongoId().withMessage('Valid serviceId is required'),
  body('allowAppointments').optional().isBoolean().withMessage('allowAppointments must be a boolean'),
  body('estimatedDurationMin').optional().isInt({ min: 1, max: 240 }),
  body('bufferTimeMin').optional().isInt({ min: 0, max: 240 }),
  body('slotCapacity').optional().isInt({ min: 1, max: 100 }),
  body('minBookingLeadTimeMin').optional().isInt({ min: 0, max: 10080 }),
  body('cancellationCutoffMin').optional().isInt({ min: 0, max: 10080 }),
  body('isAppointmentOnly').optional().isBoolean(),
  body().custom((_, { req }) => {
    const editableFields = [
      'allowAppointments',
      'estimatedDurationMin',
      'bufferTimeMin',
      'slotCapacity',
      'minBookingLeadTimeMin',
      'cancellationCutoffMin',
      'isAppointmentOnly',
    ];
    if (!editableFields.some((field) => Object.prototype.hasOwnProperty.call(req.body, field))) {
      throw new Error('Provide at least one appointment setting to update.');
    }
    return true;
  }),
];

const createCounterValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Counter name is required')
    .isLength({ max: 100 }),
  body('category')
    .trim()
    .notEmpty()
    .withMessage('Counter category is required')
    .isLength({ max: 50 }),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
  body('status')
    .optional()
    .isIn(['ACTIVE', 'INACTIVE'])
    .withMessage('Status must be ACTIVE or INACTIVE'),
  body('adminEmail')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Admin email must be a valid email'),
  body('adminPassword')
    .optional()
    .trim()
    .isLength({ min: 6, max: 128 })
    .withMessage('Admin password must be at least 6 characters'),
  // Queue configuration (stored on the counter; shown to customers).
  body('queueConfiguration').optional().isObject().withMessage('queueConfiguration must be an object'),
  body('queueConfiguration.minWaitingTime').optional().isInt({ min: 0 }).toInt(),
  body('queueConfiguration.maxQueueCapacity').optional().isInt({ min: 0 }).toInt(),
  body('queueConfiguration.estimatedServiceDuration').optional().isInt({ min: 1, max: 480 }).toInt(),
  body('queueConfiguration.tokenPrefix').optional().trim().isLength({ min: 1, max: 6 }),
  body('queueConfiguration.allowWalkIn').optional().isBoolean().toBoolean(),
  body('queueConfiguration.allowOnlineBooking').optional().isBoolean().toBoolean(),
  // Backward-compat aliases (some clients send these at top level).
  body('minWaitingTime').optional().isInt({ min: 0 }).toInt(),
  body('maxQueueCapacity').optional().isInt({ min: 0 }).toInt(),
  body('estimatedServiceDuration').optional().isInt({ min: 1, max: 480 }).toInt(),
  body('tokenPrefix').optional().trim().isLength({ min: 1, max: 6 }),
  body('allowWalkIn').optional().isBoolean().toBoolean(),
  body('allowOnlineBooking').optional().isBoolean().toBoolean(),
];

const updateCounterValidator = [
  param('counterId').isMongoId().withMessage('Valid counterId is required'),
  body('name')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('Counter name cannot exceed 100 characters'),
  body('category')
    .optional()
    .trim()
    .isLength({ max: 50 })
    .withMessage('Category cannot exceed 50 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
  body('status')
    .optional()
    .isIn(['ACTIVE', 'INACTIVE'])
    .withMessage('Status must be ACTIVE or INACTIVE'),
  body('queueConfiguration').optional().isObject().withMessage('queueConfiguration must be an object'),
  body('queueConfiguration.minWaitingTime').optional().isInt({ min: 0 }).toInt(),
  body('queueConfiguration.maxQueueCapacity').optional().isInt({ min: 0 }).toInt(),
  body('queueConfiguration.estimatedServiceDuration').optional().isInt({ min: 1, max: 480 }).toInt(),
  body('queueConfiguration.tokenPrefix').optional().trim().isLength({ min: 1, max: 6 }),
  body('queueConfiguration.allowWalkIn').optional().isBoolean().toBoolean(),
  body('queueConfiguration.allowOnlineBooking').optional().isBoolean().toBoolean(),
  // Backward-compat aliases (some clients send these at top level).
  body('minWaitingTime').optional().isInt({ min: 0 }).toInt(),
  body('maxQueueCapacity').optional().isInt({ min: 0 }).toInt(),
  body('estimatedServiceDuration').optional().isInt({ min: 1, max: 480 }).toInt(),
  body('tokenPrefix').optional().trim().isLength({ min: 1, max: 6 }),
  body('allowWalkIn').optional().isBoolean().toBoolean(),
  body('allowOnlineBooking').optional().isBoolean().toBoolean(),
  body().custom((_, { req }) => {
    const editableFields = [
      'name',
      'category',
      'description',
      'status',
      'queueConfiguration',
      'minWaitingTime',
      'maxQueueCapacity',
      'estimatedServiceDuration',
      'tokenPrefix',
      'allowWalkIn',
      'allowOnlineBooking',
    ];
    if (!editableFields.some((field) => Object.prototype.hasOwnProperty.call(req.body, field))) {
      throw new Error('Provide at least one field to update.');
    }
    return true;
  }),
];

module.exports = {
  createDepartmentValidator,
  createServiceValidator,
  updateServiceAppointmentSettingsValidator,
  createCounterValidator,
  updateCounterValidator,
};
