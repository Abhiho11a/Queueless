import { useEffect, useRef } from 'react';
import { useSocket } from '../context/SocketContext';

/**
 * Custom React hook for Real-Time Queue Socket synchronization
 *
 * @param {object} options
 * @param {string} [options.serviceId] - Service ID to join service queue room
 * @param {string} [options.ticketId] - Ticket Entry ID to join private customer ticket room
 * @param {function} [options.onQueueStateChanged] - Callback on queue state updates
 * @param {function} [options.onTokenCalled] - Callback when next ticket is called
 * @param {function} [options.onTicketUpdated] - Callback on ticket status change
 */
export const useQueueSocket = ({
  serviceId,
  counterId,
  ticketId,
  onQueueStateChanged,
  onTokenCalled,
  onTicketUpdated,
} = {}) => {
  const { socket, isConnected, joinRoom, leaveRoom } = useSocket();

  // Keep latest callbacks in a ref to avoid re-subscribing or closing over stale handlers
  const callbacksRef = useRef({
    onQueueStateChanged,
    onTokenCalled,
    onTicketUpdated,
  });

  useEffect(() => {
    callbacksRef.current = {
      onQueueStateChanged,
      onTokenCalled,
      onTicketUpdated,
    };
  });

  useEffect(() => {
    if (!socket || !isConnected) return;

    // Join service queue room
    if (serviceId) {
      joinRoom(`service:${serviceId}`);
    }

    // Join counter room
    if (counterId) {
      joinRoom(`counter:${counterId}`);
    }

    // Join private customer ticket room
    if (ticketId) {
      joinRoom(`ticket:${ticketId}`);
    }

    // Socket Event Listeners using fresh callback ref
    const handleQueueStateChanged = (data) => {
      callbacksRef.current.onQueueStateChanged?.(data);
    };

    const handleTokenCalled = (data) => {
      callbacksRef.current.onTokenCalled?.(data);
    };

    const handleTicketUpdated = (data) => {
      callbacksRef.current.onTicketUpdated?.(data);
    };

    socket.on('queue:state_changed', handleQueueStateChanged);
    socket.on('queue:token_called', handleTokenCalled);
    socket.on('queue:ticket_updated', handleTicketUpdated);
    socket.on('ticket:called', handleTokenCalled);
    socket.on('ticket:updated', handleTicketUpdated);

    return () => {
      if (serviceId) leaveRoom(`service:${serviceId}`);
      if (counterId) leaveRoom(`counter:${counterId}`);
      if (ticketId) leaveRoom(`ticket:${ticketId}`);

      socket.off('queue:state_changed', handleQueueStateChanged);
      socket.off('queue:token_called', handleTokenCalled);
      socket.off('queue:ticket_updated', handleTicketUpdated);
      socket.off('ticket:called', handleTokenCalled);
      socket.off('ticket:updated', handleTicketUpdated);
    };
  }, [socket, isConnected, serviceId, counterId, ticketId, joinRoom, leaveRoom]);

  return { isConnected };
};
