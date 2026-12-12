const mongoose = require('mongoose');
const config = require('./environment');

let isConnecting = false;
let retryTimeout = null;
let isShuttingDown = false;

const setupConnectionEvents = () => {
  mongoose.connection.on('connected', () => {
    console.log(`[Database] MongoDB connected successfully: ${mongoose.connection.host} (DB: ${mongoose.connection.name})`);
    if (retryTimeout) {
      clearTimeout(retryTimeout);
      retryTimeout = null;
    }
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[Database] MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[Database] MongoDB connection lost. Attempting to reconnect...');
    if (!isShuttingDown) {
      scheduleReconnect();
    } else {
      console.log('[Database] Reconnect suppressed during shutdown.');
    }
  });

  mongoose.connection.on('reconnected', () => {
    console.log('[Database] MongoDB reconnected successfully.');
  });
};

const scheduleReconnect = (delayMs = 5000) => {
  if (isShuttingDown || retryTimeout || mongoose.connection.readyState === 1 || isConnecting) {
    return;
  }
  retryTimeout = setTimeout(() => {
    retryTimeout = null;
    connectDB();
  }, delayMs);
};

// Setup events once
setupConnectionEvents();

const connectDB = async () => {
  isShuttingDown = false;
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (isConnecting) {
    return null;
  }

  isConnecting = true;
  try {
    const conn = await mongoose.connect(config.MONGODB_URI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
    });
    isConnecting = false;
    return conn;
  } catch (error) {
    isConnecting = false;
    console.error(`[Database] MongoDB connection failed: ${error.message}`);
    if (config.NODE_ENV !== 'test') {
      console.warn('[Database] Auto-reconnecting in 5 seconds...');
      scheduleReconnect(5000);
    }
    throw error;
  }
};

const disconnectDB = async () => {
  isShuttingDown = true;
  if (retryTimeout) {
    clearTimeout(retryTimeout);
    retryTimeout = null;
  }
  try {
    await mongoose.disconnect();
    console.log('[Database] MongoDB disconnected cleanly.');
  } catch (err) {
    console.error(`[Database] Error during disconnect: ${err.message}`);
  }
};

const isDbConnected = () => mongoose.connection.readyState === 1;

module.exports = {
  connectDB,
  disconnectDB,
  isDbConnected,
};

