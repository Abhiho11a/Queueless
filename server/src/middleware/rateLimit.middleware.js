const rateLimit = require('express-rate-limit');
const config = require('../config/environment');

// If the app runs behind a proxy (e.g. Vercel/Railway/Nginx), trust the
// X-Forwarded-For header so the client IP is resolved correctly. The Express
// app sets `trust proxy` itself (see app.js); this is the limiter config.

// ── General API limiter ──────────────────────────────────────────────────
// Applied to the whole /api surface as a coarse backstop. Legit users doing
// normal browsing (web pages + a handful of API calls) stay well below this.
const generalLimiter = rateLimit({
  windowMs: config.API_RATE_LIMIT_WINDOW_MS, // e.g. 15 min
  max: config.API_RATE_LIMIT_MAX, // e.g. 300 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please try again later.',
  },
});

// ── Sensitive-operation limiters (stricter) ───────────────────────────────
// Login, registration, password/setup operations and token issuance are
// high-value targets for brute-force/abuse, so they get a much tighter cap.
const strictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: config.STRICT_RATE_LIMIT_MAX, // 30 attempts per IP per window (relaxed in tests)
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please slow down and try again later.',
  },
});

// Booking/cancellation of appointment slots and queue tickets.
const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.BOOKING_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please slow down and try again later.',
  },
});

module.exports = {
  generalLimiter,
  strictLimiter,
  bookingLimiter,
};
