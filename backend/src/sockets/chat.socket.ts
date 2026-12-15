import type { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../modules/users/user.model';
import { Conversation } from '../modules/chat/conversation.model';
import { Message } from '../modules/chat/message.model';

async function socketUser(socket: Socket) {
  const token = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) throw new Error('UNAUTHORIZED');
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (typeof payload === 'string' || !payload.sub) throw new Error('UNAUTHORIZED');
  const user = await User.findById(payload.sub).select('_id status role').lean();
  if (!user) throw new Error('UNAUTHORIZED');
  if (user.status === 'locked') throw new Error('ACCOUNT_LOCKED');
  return String(user._id);
}

export function registerChatSocket(io: Server) {
  io.on('connection', (socket) => {
    void (async () => {
      let userId: string;
      try { userId = await socketUser(socket); }
      catch (error) { socket.emit('chat:error', { code: error instanceof Error ? error.message : 'UNAUTHORIZED', message: 'Phiên chat không hợp lệ' }); socket.disconnect(true); return; }

      socket.on('chat:join', async (payload: { conversationId?: string }) => {
        try {
          const conversation = await Conversation.findById(payload?.conversationId).lean();
          if (!conversation) { socket.emit('chat:error', { code: 'NOT_FOUND', message: 'Không tìm thấy hội thoại' }); return; }
          const member = conversation.participantIds.some((id) => String(id) === userId) || String(conversation.assignedTo ?? '') === userId;
          if (!member) { socket.emit('chat:error', { code: 'FORBIDDEN_ROLE', message: 'Bạn không thuộc hội thoại này' }); return; }
          await socket.join(String(conversation._id));
          socket.emit('chat:joined', { conversationId: String(conversation._id) });
        } catch { socket.emit('chat:error', { code: 'CHAT_JOIN_FAILED', message: 'Không thể tham gia hội thoại' }); }
      });

      socket.on('chat:message', async (payload: { conversationId?: string; content?: string }) => {
        const content = payload?.content?.trim();
        if (!payload?.conversationId || !content || content.length > 4000) { socket.emit('chat:error', { code: 'VALIDATION_ERROR', message: 'Nội dung tin nhắn không hợp lệ' }); return; }
        const conversation = await Conversation.findById(payload.conversationId).lean();
        if (!conversation) { socket.emit('chat:error', { code: 'NOT_FOUND', message: 'Không tìm thấy hội thoại' }); return; }
        const member = conversation.participantIds.some((id) => String(id) === userId) || String(conversation.assignedTo ?? '') === userId;
        if (!member) { socket.emit('chat:error', { code: 'FORBIDDEN_ROLE', message: 'Bạn không thuộc hội thoại này' }); return; }
        const message = await Message.create({ conversationId: conversation._id, senderId: userId, senderType: 'user', content });
        await Conversation.updateOne({ _id: conversation._id }, { $set: { updatedAt: new Date() } });
        io.to(String(conversation._id)).emit('chat:message', message);
      });
    })();
  });
}
