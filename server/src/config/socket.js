const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('./environment');
const User = require('../models/User');
const { canJoinRoom } = require('../services/socketScope.service');

let ioInstance = null;

const initSocket = (httpServer) => {
  // Origin policy for the Socket.IO handshake. The CORS option alone only
  // controls HTTP long-polling responses and does NOT reject WebSocket
  // upgrade requests, so we also enforce the same allowed-origin list in
  // allowRequest for all transports. Requests with no Origin header (native
  // / non-browser clients) are allowed; a browser-provided Origin must appear
  // in the configured list or the handshake is refused.
  const allowedOrigins = config.CORS_ORIGINS;
  const isOriginAllowed = (origin) => {
    if (!origin) return true; // no Origin header -> client/browser or non-web
    return allowedOrigins.includes(origin);
  };

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins.length ? allowedOrigins : false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (typeof origin === 'string' && !isOriginAllowed(origin)) {
        callback('Origin not allowed', false);
        return;
      }
      callback(null, true);
    },
    pingTimeout: config.SOCKET_PING_TIMEOUT || 20000,
    pingInterval: config.SOCKET_PING_INTERVAL || 25000,
  });

  // Authentication & Session Middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (token) {
        const decoded = jwt.verify(token, config.JWT_SECRET);
        if (decoded && decoded.id) {
          const user = await User.findById(decoded.id).select('platformRole role status +sessionVersion');
          if (!user || user.status !== 'ACTIVE') {
            next();
            return;
          }
          if (Number(decoded.sv || 0) !== Number(user.sessionVersion || 0)) {
            next();
            return;
          }
          socket.userId = decoded.id;
          socket.userRole = decoded.role;
          socket.organizationId = decoded.organizationId || null;
          // Remember the session version this socket authenticated with so a
          // later password change / logout can evict stale sockets (BUG-06).
          socket.sessionVersion = Number(decoded.sv || 0);
          // Resolve platform admin from the live User record (platform role is
          // the source of truth; never from the token alone).
          socket.isPlatformAdmin = Boolean(user && User.isPlatformAdmin(user));
          socket.join(`user:${decoded.id}`);
          console.log(`[Socket.IO] Authenticated socket ${socket.id} for user ${decoded.id} (${decoded.role})`);
        }
      }
      next();
    } catch (err) {
      // Allow unauthenticated/guest sockets (public queue viewer presence, tracking without account)
      next();
    }
  });

  // ── Room authorization ────────────────────────────────────────────────────
  // Rejects joins to rooms the client is not entitled to, so a malicious client
  // cannot subscribe to another customer's or organization's private events.
  // Authorization is delegated to the membership-aware socketScope.service
  // (Phase 2.2 §7), which revalidates membership/assignment state on every join.
  const authorizeRoomJoin = async (socket, room) => canJoinRoom(socket, room);

  io.on('connection', (socket) => {
    console.log(`[Socket.IO] Client connected: ${socket.id}`);

    // Join room event (org, service queue, counter, or customer ticket).
    // Wrapped in try/catch: Socket.IO does not catch async handler
    // rejections, so an authorization/DB error must never crash the process
    // or leak internals to the client (BUG-05).
    socket.on('join_room', async (roomName) => {
      if (typeof roomName !== 'string' || !roomName.trim()) {
        socket.emit('room_error', { message: 'Invalid room name' });
        return;
      }
      const room = roomName.trim();
      try {
        const allowed = await authorizeRoomJoin(socket, room);
        if (!allowed) {
          socket.emit('room_error', { room, message: 'You are not authorized to join this room' });
          console.warn(`[Socket.IO] DENIED join ${socket.id} → room: ${room}`);
          return;
        }
        socket.join(room);
        console.log(`[Socket.IO] Client ${socket.id} joined room: ${room}`);
        socket.emit('room_joined', { room, timestamp: new Date().toISOString() });
      } catch (err) {
        console.warn(`[Socket.IO] join_room failed for ${socket.id}:`, err.message);
        socket.emit('room_error', { room, message: 'Internal error joining room' });
      }
    });

    // Leave room event
    socket.on('leave_room', (roomName) => {
      if (typeof roomName !== 'string' || !roomName.trim()) return;
      const room = roomName.trim();
      try {
        socket.leave(room);
        console.log(`[Socket.IO] Client ${socket.id} left room: ${room}`);
        socket.emit('room_left', { room, timestamp: new Date().toISOString() });
      } catch (err) {
        console.warn(`[Socket.IO] leave_room failed for ${socket.id}:`, err.message);
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id} (Reason: ${reason})`);
    });
  });

  // Initialize live presence tracking for service viewers
  const { initPresenceSocket } = require('../sockets/presenceSocket');
  initPresenceSocket(io);

  ioInstance = io;
  return io;
};

const getIO = () => {
  if (!ioInstance) {
    throw new Error('Socket.IO has not been initialized. Call initSocket(httpServer) first.');
  }
  return ioInstance;
};

module.exports = {
  initSocket,
  getIO,
};
