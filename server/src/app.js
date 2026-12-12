const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/environment');
const apiRoutes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middleware/error.middleware');
const { generalLimiter } = require('./middleware/rateLimit.middleware');
const { requestContext } = require('./middleware/requestContext.middleware');

const app = express();

app.use(requestContext);

// Express rate-limit sees the real client IP via req.ip, which Express derives
// from the forwarded headers only when a trust-proxy value is set. We honor
// the configurable TRUST_PROXY setting (default: disabled). This keeps
// dev/test free of header trust and lets staging/production pin the exact
// proxy hop count or trusted proxy address list instead of blind-trusting all
// X-Forwarded-For values.
app.set('trust proxy', config.TRUST_PROXY);

// Security headers
app.use(helmet());

// CORS configuration. The allowed-origin list is environment-scoped in
// config (staging/production use only the configured CORS_ORIGIN list;
// development/test additionally allow the localhost Vite origins). An empty
// list disables cross-origin access entirely (safe fail-closed).
app.use(
  cors({
    origin: config.CORS_ORIGINS.length ? config.CORS_ORIGINS : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id', 'x-workspace'],
  })
);

// Request body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// HTTP request logging
if (config.NODE_ENV !== 'test') {
  app.use(morgan(config.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Coarse API-wide rate limiting (backstop).
app.use('/api', generalLimiter);

// API Routes
app.use('/api', apiRoutes);



// 404 Route Handler
app.use(notFoundHandler);

// Centralized Error Handler
app.use(errorHandler);

module.exports = app;
