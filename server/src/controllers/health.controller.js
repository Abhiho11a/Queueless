const mongoose = require('mongoose');
const { ApiResponse } = require('../utils/apiResponse');
const config = require('../config/environment');

const getHealth = (req, res) => {
  const dbStatusMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const dbState = mongoose.connection.readyState;
  const dbStatus = dbStatusMap[dbState] || 'unknown';

  const healthData = {
    status: 'healthy',
    service: 'QueueLess API',
    environment: config.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatus,
      isConnected: dbState === 1,
    },
    version: '1.0.0',
  };

  return ApiResponse.success(res, 200, 'QueueLess API is operational', healthData);
};

const getReady = async (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  let pingSucceeded = false;
  if (dbConnected) {
    try {
      await mongoose.connection.db.admin().ping();
      pingSucceeded = true;
    } catch (error) {
      pingSucceeded = false;
    }
  }
  const readiness = {
    status: pingSucceeded ? 'ready' : 'not_ready',
    service: 'QueueLess API',
    environment: config.NODE_ENV,
    database: {
      isConnected: dbConnected,
      pingSucceeded,
    },
    timestamp: new Date().toISOString(),
  };
  if (!pingSucceeded) {
    return ApiResponse.error(res, 503, 'QueueLess API is not ready', readiness);
  }
  return ApiResponse.success(res, 200, 'QueueLess API is ready', readiness);
};

module.exports = {
  getHealth,
  getReady,
};
