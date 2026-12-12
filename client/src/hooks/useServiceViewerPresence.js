import { useState, useEffect, useRef, useMemo } from 'react';
import { useSocket } from '../context/SocketContext';
import axios from 'axios';
import { API_BASE_URL } from '../config';

// Generate a random stable tabId per browser tab session
const getTabId = () => {
  let tabId = sessionStorage.getItem('queueless_tab_id');
  if (!tabId) {
    tabId = 'tab_' + Math.random().toString(36).substring(2, 11);
    sessionStorage.setItem('queueless_tab_id', tabId);
  }
  return tabId;
};

/**
 * Custom Hook: useServiceViewerPresence
 * 
 * Subscribes to real-time viewer presence and active queue metrics for a specific service desk.
 * Handles joins, heartbeats, cleanups on unmount/navigation, reconnects, and socket failures.
 *
 * @param {string} serviceId - MongoDB ObjectId of the service
 * @param {Object} options - Fallback initial values { initialWaiting, initialEstWait }
 */
export function useServiceViewerPresence(serviceId, options = {}) {
  const { initialWaiting = 0, initialEstWait = 0 } = options;
  const { socket, isConnected } = useSocket();

  const [viewerCount, setViewerCount] = useState(null);
  const [waitingCount, setWaitingCount] = useState(initialWaiting);
  const [estWaitMinutes, setEstWaitMinutes] = useState(initialEstWait);
  const [presenceStatus, setPresenceStatus] = useState('LOADING'); // 'LOADING' | 'LIVE' | 'DISCONNECTED' | 'ERROR'

  const tabId = useMemo(() => getTabId(), []);
  const heartbeatTimerRef = useRef(null);
  const serviceIdRef = useRef(serviceId);

  useEffect(() => {
    serviceIdRef.current = serviceId;
  }, [serviceId]);

  // Sync initial props if they arrive late
  useEffect(() => {
    if (initialWaiting !== undefined && initialWaiting !== null) {
      setWaitingCount(initialWaiting);
    }
  }, [initialWaiting]);

  useEffect(() => {
    if (initialEstWait !== undefined && initialEstWait !== null) {
      setEstWaitMinutes(initialEstWait);
    }
  }, [initialEstWait]);

  // â”€â”€â”€ 1. Fetch Initial Live Stats from REST Endpoint â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    if (!serviceId) return;

    let isMounted = true;
    const fetchInitialStats = async () => {
      try {
        const baseUrl = API_BASE_URL;

        const res = await axios.get(`${baseUrl}/hierarchy/public/services/${serviceId}/live-stats`);
        if (isMounted && res.data?.success && res.data.data) {
          const stats = res.data.data;
          if (typeof stats.totalWaiting === 'number') {
            setWaitingCount(stats.totalWaiting);
          }
          if (typeof stats.viewerCount === 'number') {
            setViewerCount((prev) => (prev !== null ? prev : stats.viewerCount));
          }
          if (typeof stats.estimatedWaitMinutes === 'number') {
            setEstWaitMinutes(stats.estimatedWaitMinutes);
          }
          setPresenceStatus((prev) => (prev === 'LOADING' ? (isConnected ? 'LIVE' : 'DISCONNECTED') : prev));
        }
      } catch (err) {
        // Fallback silently without throwing; Socket.IO will supply or fallback remains
        console.warn('[ViewerPresence] REST fallback stats note:', err.message);
      }
    };

    fetchInitialStats();

    return () => {
      isMounted = false;
    };
  }, [serviceId, isConnected]);

  // â”€â”€â”€ 2. Socket.IO Real-Time Join, Leave, Heartbeat, and Events â”€â”€â”€â”€â”€
  useEffect(() => {
    if (!serviceId || !socket) return;

    const sId = serviceId;

    // Join handler
    const joinPresence = () => {
      if (socket.connected) {
        socket.emit('service:viewer:join', { serviceId: sId, tabId });
        setPresenceStatus('LIVE');
      } else {
        setPresenceStatus('DISCONNECTED');
      }
    };

    // Event: viewer count updated
    const handleViewerCount = (payload) => {
      if (payload && payload.serviceId === sId) {
        setViewerCount(payload.viewerCount);
        setPresenceStatus('LIVE');
      }
    };

    // Event: queue state changed (waiting count, estimation, tokens)
    const handleQueueStateChanged = (payload) => {
      if (payload && payload.serviceId === sId) {
        if (typeof payload.totalWaiting === 'number') {
          setWaitingCount(payload.totalWaiting);
        }
        if (payload.estimation && typeof payload.estimation.estimatedWaitMinutes === 'number') {
          setEstWaitMinutes(payload.estimation.estimatedWaitMinutes);
        }
      }
    };

    // Event: socket connect / reconnect
    const handleConnect = () => {
      joinPresence();
    };

    // Event: socket disconnect
    const handleDisconnect = () => {
      setPresenceStatus('DISCONNECTED');
    };

    // Register listeners
    socket.on('service:viewer-count', handleViewerCount);
    socket.on('queue:state_changed', handleQueueStateChanged);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);

    // Initial join attempt
    joinPresence();

    // â”€â”€â”€ 3. Heartbeat Timer (every 15 seconds) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    heartbeatTimerRef.current = setInterval(() => {
      if (socket.connected && serviceIdRef.current) {
        socket.emit('service:viewer:heartbeat', { serviceId: serviceIdRef.current, tabId });
      }
    }, 15000);

    // â”€â”€â”€ 4. Visibility Change Listener (Tab focus/blur) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && socket.connected && serviceIdRef.current) {
        socket.emit('service:viewer:heartbeat', { serviceId: serviceIdRef.current, tabId });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // â”€â”€â”€ 5. Cleanup on Unmount or Service Switch â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    return () => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      if (socket) {
        socket.emit('service:viewer:leave', { serviceId: sId, tabId });
        socket.off('service:viewer-count', handleViewerCount);
        socket.off('queue:state_changed', handleQueueStateChanged);
        socket.off('connect', handleConnect);
        socket.off('disconnect', handleDisconnect);
      }
    };
  }, [serviceId, socket, tabId]);

  // â”€â”€â”€ 6. Derived Demand Signal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const demandSignal = useMemo(() => {
    const vc = viewerCount || 0;
    const wc = waitingCount || 0;

    if (wc >= 8 || vc >= 10 || (wc >= 4 && vc >= 6)) {
      return {
        level: 'HIGH',
        label: 'High Demand',
        description: 'Elevated viewer traffic & active queue demand',
        badgeClass: 'bg-amber-500/10 text-amber-700 border-amber-500/20',
        dotClass: 'bg-amber-400 animate-ping',
      };
    }

    if (wc >= 2 || vc >= 3) {
      return {
        level: 'NORMAL',
        label: 'Moderate Activity',
        description: 'Steady demand and typical wait expectations',
        badgeClass: 'bg-brand-500/10 text-brand-600 border-brand-500/20',
        dotClass: 'bg-brand-400',
      };
    }

    return {
      level: 'LOW',
      label: 'Low Activity',
      description: 'Immediate availability & minimal wait',
      badgeClass: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
      dotClass: 'bg-emerald-400',
    };
  }, [waitingCount, viewerCount]);

  return {
    viewerCount: viewerCount !== null ? viewerCount : 0,
    hasViewerData: viewerCount !== null,
    waitingCount,
    estWaitMinutes,
    presenceStatus, // 'LOADING' | 'LIVE' | 'DISCONNECTED' | 'ERROR'
    isLive: presenceStatus === 'LIVE',
    demandSignal,
  };
}
