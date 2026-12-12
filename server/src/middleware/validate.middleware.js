const { validationResult } = require('express-validator');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * Middleware to process express-validator results.
 * If validation errors exist, returns a 422 response with detailed field errors.
 * Otherwise, passes control to the next middleware/controller.
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    // Never echo submitted values back (BUG-21): fields such as passwords and
    // invitation/setup tokens must not appear in response bodies (or any
    // downstream logs/analytics that capture them).
    const formattedErrors = errors.array().map((err) => ({
      field: err.path,
      message: err.msg,
    }));

    return ApiResponse.error(res, 422, 'Validation failed', formattedErrors);
  }

  next();
};

module.exports = { validate };
