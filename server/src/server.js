const http = require('http');
const app = require('./app');
const config = require('./config/environment');
const { connectDB, disconnectDB } = require('./config/db');
const { ensureCounterIndexesSafe } = require('./config/counterIndexes');
const { initSocket } = require('./config/socket');
const { startSocketAccessSweep, stopSocketAccessSweep } = require('./services/socketAccess.service');
const { stopPresenceCleanup } = require('./sockets/presenceSocket');

const httpServer = http.createServer(app);

// Initialize Socket.IO
const io = initSocket(httpServer);

// Defense-in-depth: revalidate live socket private subscriptions periodically so
// time-based assignment expiry and any missed lifecycle transition evict stale
// access even if a caller forgets to call revokeForMembership / revokeForOrganization.
startSocketAccessSweep();
let shutdownPromise = null;
let listening = false;
let exitInitiated = false;

const startServer = async () => {
  // Defense-in-depth (BUG-05): socket handlers are hardened individually,
  // but a stray unhandled rejection must be logged instead of terminating
  // the process. Registered only for the real entrypoint, not test imports.
  process.on('unhandledRejection', (err) => {
    console.error('[Server] Unhandled rejection:', err && err.message ? err.message : err);
  });

  try {
    // Attempt database connection
    await connectDB();

    // Self-heal obsolete counter indexes (Organization -> Counter architecture).
    // Never throws: a failure here must not prevent the API from booting.
    await ensureCounterIndexesSafe();

    // Start listening
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        httpServer.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        listening = true;
        httpServer.off('error', onError);
        resolve();
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(config.PORT, '0.0.0.0');
    });
    console.log(`====================================================`);
    console.log(`🚀 QueueLess Server running in [${config.NODE_ENV}] mode`);
    console.log(`📡 Listening on: 0.0.0.0:${config.PORT} (PID: ${process.pid})`);
    console.log(`🔌 Socket.IO initialized & ready for connections`);
    console.log(`====================================================`);
  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      console.error(`====================================================`);
      console.error(`❌ Port ${config.PORT} is already in use.`);
      console.error(`   Another process may be holding port ${config.PORT}.`);
      console.error(`   PID: ${process.pid}`);
      console.error(`   Please stop the existing process or use a different port:`);
      console.error(`   PORT=<different-port> npm run dev`);
      console.error(`====================================================`);
    } else {
      console.error(`[Server] Failed to start: ${error.message}`);
    }
    await shutdown();
    process.exitCode = 1;
    process.exit(1);
  }
};

// Graceful termination handling — single-flight, idempotent
const shutdown = async () => {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    console.log('\n[Server] Graceful shutdown initiated...');
    exitInitiated = true;
    stopSocketAccessSweep();
    stopPresenceCleanup();
    io.disconnectSockets(true);
    await new Promise((resolve) => {
      io.close(() => resolve());
    });
    if (listening) {
      listening = false;
      await new Promise((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    await disconnectDB();
    console.log('[Server] HTTP, Socket.IO, and database connections closed.');
  })();
  return shutdownPromise;
};

const handleSignal = async (signal) => {
  if (exitInitiated) {
    // Already shutting down; wait for in-flight shutdown to complete
    await shutdown();
    return;
  }
  exitInitiated = true;
  try {
    await shutdown();
  } catch (err) {
    console.error('[Server] Error during graceful shutdown:', err);
  }
  if (signal === 'SIGUSR2') {
    // nodemon restart: let nodemon spawn the new process after we exit
    process.exit(0);
    return;
  }
  process.exit(0);
};

process.on('SIGTERM', () => handleSignal('SIGTERM'));
process.on('SIGINT', () => handleSignal('SIGINT'));
process.once('SIGUSR2', () => handleSignal('SIGUSR2'));

// Handle uncaught exceptions as a last resort
process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err.message);
  shutdown().then(() => {
    process.exitCode = 1;
    process.exit(1);
  });
});

if (require.main === module) {
  startServer();
}

module.exports = {
  httpServer,
  app,
  io,
  startServer,
  shutdown,
  handleSignal,
};
