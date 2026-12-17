import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { registerChatSocket } from './chat.socket';
import { registerNotificationSocket } from './notification.socket';
import { setNotificationRealtimeHook } from '../modules/notifications/notifications.service';

export function setupSockets(httpServer: HttpServer) {
  const io = new Server(httpServer, { cors: { origin: true, credentials: true } });
  registerChatSocket(io);
  registerNotificationSocket(io);
  setNotificationRealtimeHook((notification) => {
    const userId = (notification as { userId?: { toString(): string } | string } | null)?.userId;
    if (userId) io.to(`user:${userId.toString()}`).emit('notification:new', notification);
  });
  return io;
}
