import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { registerChatSocket } from './chat.socket';

export function setupSockets(httpServer: HttpServer) {
  const io = new Server(httpServer, { cors: { origin: true, credentials: true } });
  registerChatSocket(io);
  return io;
}
