import { useEffect, useRef } from 'react';
import { useSocket } from '../context/SocketContext';

const EVENT_NAMES = [
  'appointment:booked',
  'appointment:cancelled',
  'appointment:checked_in',
  'appointment:status_changed',
];

export function useAppointmentUpdates(onUpdate, branchId = null) {
  const { socket, isConnected, joinRoom, leaveRoom } = useSocket();
  const onUpdateRef = useRef(onUpdate);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleUpdate = () => onUpdateRef.current?.();
    EVENT_NAMES.forEach((eventName) => socket.on(eventName, handleUpdate));
    return () => EVENT_NAMES.forEach((eventName) => socket.off(eventName, handleUpdate));
  }, [socket]);

  useEffect(() => {
    if (!branchId || !isConnected) return undefined;
    const room = `branch:${branchId}`;
    joinRoom(room);
    return () => leaveRoom(room);
  }, [branchId, isConnected, joinRoom, leaveRoom]);
}
