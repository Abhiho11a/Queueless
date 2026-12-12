const { ApiResponse, AppError } = require('../utils/apiResponse');
const config = require('../config/environment');

/**
 * Centralized Error Handling Middleware
 */
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let details = err.details || null;

  // Handle Mongoose duplicate key error (E11000)
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `A record with this ${field} already exists.`;
    details = { duplicateField: field };
  }

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    statusCode = 422;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // Handle CastError (invalid MongoDB ObjectId)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid format for resource identifier.';
  }

  // Handle JWT invalid or expired token
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token. Please log in again.';
  }
  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired. Please log in again.';
  }

  // Never leak internal error details (driver messages, stack-derived text)
  // to clients on 5xx — in ANY environment (BUG-21). Details stay server-side.
  if (statusCode >= 500) {
    message = 'Internal server error. Please try again later.';
    details = null;
  }

  // Log full error server-side for 5xx in every environment; in development
  // log everything. Clients only ever receive the sanitized payload below.
  if (statusCode >= 500 || config.NODE_ENV === 'development') {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} - ${statusCode}:`, err.message);
    if (statusCode >= 500) {
      console.error(err.stack);
    }
  }

  const payload = { success: false, message };
  if (details !== null) {
    payload.error = details;
  }
  if (err.code && typeof err.code === 'string') {
    payload.code = err.code;
  }
  if (err.data !== undefined) {
    payload.data = err.data;
  }
  return res.status(statusCode).json(payload);
};

/**
 * 404 Route Not Found Middleware
 */
const notFoundHandler = (req, res, next) => {
  return ApiResponse.error(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
};

module.exports = {
  errorHandler,
  notFoundHandler,
};
