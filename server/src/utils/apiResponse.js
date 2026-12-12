/**
 * Standardized API Response Utilities
 * Ensures consistent response format across all controllers and middlewares.
 */

class ApiResponse {
  /**
   * Success response wrapper
   * @param {Object} res - Express response object
   * @param {Number} statusCode - HTTP status code (default 200)
   * @param {String} message - Human-readable success message
   * @param {Any} data - Response payload data
   */
  static success(res, statusCode = 200, message = 'Success', data = {}) {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
    });
  }

  /**
   * Created (201) response wrapper
   */
  static created(res, message = 'Resource created successfully', data = {}) {
    return this.success(res, 201, message, data);
  }

  /**
   * Error response wrapper
   * @param {Object} res - Express response object
   * @param {Number} statusCode - HTTP error code (default 500)
   * @param {String} message - User-friendly error message
   * @param {Any} error - Detailed error object or validation errors
   */
  static error(res, statusCode = 500, message = 'An unexpected error occurred', error = null) {
    const payload = {
      success: false,
      message,
    };

    if (error !== null) {
      payload.error = error;
    }

    return res.status(statusCode).json(payload);
  }
}

class AppError extends Error {
  constructor(message, statusCode = 400, details = null, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = {
  ApiResponse,
  AppError,
};
