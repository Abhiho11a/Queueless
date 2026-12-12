const crypto = require('crypto');

const requestContext = (req, res, next) => {
  const supplied = typeof req.headers['x-request-id'] === 'string'
    ? req.headers['x-request-id'].trim()
    : '';
  const requestId = supplied && supplied.length <= 128
    ? supplied
    : crypto.randomUUID();
  req.requestId = requestId;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
};

module.exports = { requestContext };
