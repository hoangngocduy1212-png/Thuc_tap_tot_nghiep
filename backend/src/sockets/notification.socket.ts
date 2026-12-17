import type { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../modules/users/user.model';

async function authenticatedUserId(socket: Socket): Promise<string> {
  const token = typeof socket.handshake.auth?.token === 'string'
    ? socket.handshake.auth.token
    : socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) throw new Error('UNAUTHORIZED');
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (typeof payload === 'string' || !payload.sub) throw new Error('UNAUTHORIZED');
  const user = await User.findById(payload.sub).select('_id status').lean();
  if (!user || user.status === 'locked') throw new Error('UNAUTHORIZED');
  return String(user._id);
}

export function registerNotificationSocket(io: Server): void {
  io.on('connection', (socket) => {
    void authenticatedUserId(socket)
      .then((userId) => socket.join(`user:${userId}`))
      .catch(() => socket.disconnect(true));
  });
}