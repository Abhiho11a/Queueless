import React, { createContext, useContext, useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { SOCKET_URL } from '../config';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { token } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionState, setConnectionState] = useState('connecting'); // 'connecting' | 'connected' | 'disconnected' | 'reconnecting' | 'error'

  const socketRef = useRef(null);
  const initialTokenRef = useRef(token);
  // Store active rooms in a Set ref so membership changes never trigger React re-renders or dependency cascades
  const activeRoomsRef = useRef(new Set());

  // ─── 1. Establish Single Stable Socket Instance ─────────────────────────────
  useEffect(() => {
    const socketUrl = SOCKET_URL || window.location.origin;

    const socketInstance = io(socketUrl, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 15,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
      // Default to polling first for clean HTTP handshake, then upgrade seamlessly to WebSocket
      transports: ['polling', 'websocket'],
      auth: {
        token: initialTokenRef.current || undefined,
      },
    });

    socketRef.current = socketInstance;

    socketInstance.on('connect', () => {
      console.log('[Socket] Connected to server with ID:', socketInstance.id);
      setIsConnected(true);
      setConnectionState('connected');

      // Re-join all active rooms on initial connect or reconnect
      if (activeRoomsRef.current.size > 0) {
        activeRoomsRef.current.forEach((room) => {
          socketInstance.emit('join_room', room);
        });
      }
    });

    socketInstance.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
      setIsConnected(false);
      setConnectionState('disconnected');
    });

    socketInstance.on('connect_error', (err) => {
      console.warn('[Socket] Connection error:', err.message);
      setIsConnected(false);
      setConnectionState('error');
    });

    socketInstance.io.on('reconnect_attempt', () => {
      setConnectionState('reconnecting');
    });

    socketInstance.io.on('reconnect', (attempt) => {
      console.log('[Socket] Reconnected after attempt:', attempt);
      setIsConnected(true);
      setConnectionState('connected');
    });

    socketInstance.io.on('reconnect_failed', () => {
      console.warn('[Socket] Reconnection failed after max attempts');
      setConnectionState('error');
    });

    setSocket(socketInstance);

    // React can clean up and replay the effect before the microtask queue runs.
    // Only the instance that survived setup should open a transport.
    queueMicrotask(() => {
      if (socketRef.current === socketInstance) socketInstance.connect();
    });

    return () => {
      console.log('[Socket] Provider unmounting, disconnecting socket...');
      socketInstance.removeAllListeners();
      socketInstance.disconnect();
      socketRef.current = null;
    };
  }, []); // Run once on mount

  // ─── 2. Update Socket Auth on Token Changes (Login/Logout) ─────────────────
  useEffect(() => {
    if (!socketRef.current) return;
    socketRef.current.auth = { token: token || undefined };
    if (socketRef.current.connected) {
      // Re-authenticate existing connection smoothly
      socketRef.current.disconnect().connect();
    }
  }, [token]);

  // ─── 3. Stable Room Join / Leave Methods ─────────────────────────────────────
  // These functions do NOT call setState. They have zero dependency churn.
  const joinRoom = useCallback((roomName) => {
    if (!roomName || typeof roomName !== 'string') return;
    const room = roomName.trim();
    if (!room) return;

    activeRoomsRef.current.add(room);
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('join_room', room);
    }
  }, []);

  const leaveRoom = useCallback((roomName) => {
    if (!roomName || typeof roomName !== 'string') return;
    const room = roomName.trim();
    if (!room) return;

    activeRoomsRef.current.delete(room);
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('leave_room', room);
    }
  }, []);

  const getActiveRooms = useCallback(() => {
    return Array.from(activeRoomsRef.current);
  }, []);

  // ─── 4. Memoized Context Value ──────────────────────────────────────────────
  const contextValue = useMemo(
    () => ({
      socket,
      isConnected,
      connectionState,
      joinRoom,
      leaveRoom,
      getActiveRooms,
    }),
    [socket, isConnected, connectionState, joinRoom, leaveRoom, getActiveRooms]
  );

  return <SocketContext.Provider value={contextValue}>{children}</SocketContext.Provider>;
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};
