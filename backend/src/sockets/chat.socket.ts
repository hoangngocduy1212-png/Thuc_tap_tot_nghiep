import type { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../modules/users/user.model';
import { Conversation } from '../modules/chat/conversation.model';
import { sendMessage, setChatRealtimeHook, type ChatRealtimeEvent } from '../modules/chat/chat.service';
import { Notification } from '../modules/notifications/notification.model';
import { createNotification, publishNotification } from '../modules/notifications/notifications.service';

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
  setChatRealtimeHook(async (event: ChatRealtimeEvent) => {
    if (event.type === 'message:new') {
      const { conversationId, message, recipientIds } = event;
      const conversationRoom = `conversation:${conversationId}`;
      io.to(conversationRoom).emit('message:new', message);
      const conversation = await Conversation.findById(conversationId).select('lastMessage lastMessageAt').lean();
      for (const recipientId of recipientIds) {
        const userRoom = `user:${recipientId}`;
        io.to(userRoom).emit('conversation:updated', { conversationId, lastMessage: conversation?.lastMessage, lastMessageAt: conversation?.lastMessageAt });
        const sockets = await io.in(userRoom).fetchSockets();
        const isViewingConversation = sockets.some((client) => client.rooms.has(conversationRoom));
        if (isViewingConversation) continue;
        const notification = await Notification.findOneAndUpdate(
          { userId: recipientId, type: 'chat_new_message', refType: 'conversation', refId: conversationId, read: false },
          { $set: { title: 'Tin nhắn mới', message: (message as { content?: string })?.content || 'Bạn có tin nhắn mới.', createdAt: new Date() } },
          { new: true },
        ).lean();
        if (notification) await publishNotification(notification);
        else await createNotification({
          userId: recipientId,
          type: 'chat_new_message',
          title: 'Tin nhắn mới',
          message: (message as { content?: string })?.content || 'Bạn có tin nhắn mới.',
          refType: 'conversation',
          refId: conversationId,
        });
      }
      return;
    }
    io.to(`conversation:${event.conversationId}`).emit('message:read', { userId: event.userId, lastReadAt: event.lastReadAt });
  });

  io.on('connection', (socket) => {
    void (async () => {
      let userId: string;
      try { userId = await socketUser(socket); }
      catch (error) { socket.emit('chat:error', { code: error instanceof Error ? error.message : 'UNAUTHORIZED', message: 'Phiên chat không hợp lệ' }); socket.disconnect(true); return; }
      await socket.join(`user:${userId}`);

      const joinConversation = async (payload: { conversationId?: string }) => {
        try {
          const conversation = await Conversation.findById(payload?.conversationId).lean();
          if (!conversation) { socket.emit('chat:error', { code: 'NOT_FOUND', message: 'Không tìm thấy hội thoại' }); return; }
          const member = conversation.participantIds.some((id) => String(id) === userId) || String(conversation.assignedTo ?? '') === userId;
          if (!member) { socket.emit('chat:error', { code: 'FORBIDDEN_ROLE', message: 'Bạn không thuộc hội thoại này' }); return; }
          await socket.join(`conversation:${conversation._id}`);
          socket.emit('chat:joined', { conversationId: String(conversation._id) });
        } catch { socket.emit('chat:error', { code: 'CHAT_JOIN_FAILED', message: 'Không thể tham gia hội thoại' }); }
      };
      socket.on('conversation:join', joinConversation);
      socket.on('chat:join', joinConversation);
      socket.on('conversation:leave', (payload: { conversationId?: string }) => {
        if (payload?.conversationId) void socket.leave(`conversation:${payload.conversationId}`);
      });

      socket.on('message:send', async (payload: { conversationId?: string; content?: string }) => {
        try {
          if (!payload?.conversationId || typeof payload.content !== 'string') throw new Error('VALIDATION_ERROR');
          await sendMessage(payload.conversationId, userId, payload.content);
        } catch (error) {
          socket.emit('chat:error', { code: error instanceof Error ? error.message : 'CHAT_SEND_FAILED', message: 'Không thể gửi tin nhắn' });
        }
      });

      socket.on('chat:message', async (payload: { conversationId?: string; content?: string }) => {
        if (!payload?.conversationId || typeof payload.content !== 'string') return;
        try { await sendMessage(payload.conversationId, userId, payload.content); }
        catch (error) { socket.emit('chat:error', { code: error instanceof Error ? error.message : 'CHAT_SEND_FAILED', message: 'Không thể gửi tin nhắn' }); }
      });

      const forwardTyping = async (eventName: 'typing:start' | 'typing:stop', payload: { conversationId?: string }) => {
        const conversationId = payload?.conversationId;
        if (!conversationId || !socket.rooms.has(`conversation:${conversationId}`)) return;
        const conversation = await Conversation.findById(conversationId).select('participantIds').lean();
        if (!conversation?.participantIds.some((id) => String(id) === userId)) return;
        socket.to(`conversation:${conversationId}`).emit(eventName, { conversationId, userId });
      };
      socket.on('typing:start', (payload: { conversationId?: string }) => { void forwardTyping('typing:start', payload); });
      socket.on('typing:stop', (payload: { conversationId?: string }) => { void forwardTyping('typing:stop', payload); });
    })();
  });
}
