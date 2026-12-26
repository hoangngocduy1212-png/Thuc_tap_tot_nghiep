import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { ChatConversation, ChatMessage, ChatListResult } from '../types';

export async function openLandlordConversation(listingId: string): Promise<{ id: string; created: boolean }> {
  const { data } = await apiClient.post<ApiSuccess<{ conversationId: string; conversation: ChatConversation; created: boolean }>>('/chat/conversations/landlord', { listingId });
  return { id: data.data.conversationId, created: data.data.created };
}

export async function openAppointmentConversation(appointmentId: string): Promise<{ id: string; created: boolean }> {
  const { data } = await apiClient.post<ApiSuccess<{ conversationId: string; created: boolean }>>('/chat/conversations/appointment', { appointmentId });
  return { id: data.data.conversationId, created: data.data.created };
}

export async function openRoommateConversation(postId: string): Promise<{ id: string; created: boolean }> {
  const { data } = await apiClient.post<ApiSuccess<{ conversationId: string; conversation: ChatConversation; created: boolean }>>(`/roommate-posts/${postId}/conversation`);
  return { id: data.data.conversationId, created: data.data.created };
}

export async function getConversations(params: { page?: number; limit?: number; listingId?: string; type?: 'landlord' | 'roommate' | 'all' } = {}): Promise<ChatListResult> {
  const { data } = await apiClient.get<ApiSuccess<ChatConversation[]> & { meta?: ChatListResult['meta'] }>('/chat/conversations', { params: { type: 'landlord', page: 1, limit: 30, ...params } });
  return { conversations: data.data, meta: data.meta ?? { page: 1, limit: 30, total: data.data.length, unreadCount: 0 } };
}

export async function getConversation(id: string): Promise<ChatConversation> {
  const { data } = await apiClient.get<ApiSuccess<{ conversation: ChatConversation }>>(`/chat/conversations/${id}`);
  return data.data.conversation;
}

export async function getMessages(conversationId: string, before?: string, limit = 30): Promise<ChatMessage[]> {
  const { data } = await apiClient.get<ApiSuccess<{ messages: ChatMessage[] }>>(`/chat/conversations/${conversationId}/messages`, { params: { limit, ...(before ? { before } : {}) } });
  return data.data.messages;
}

export async function sendMessage(conversationId: string, content: string, clientId?: string): Promise<ChatMessage> {
  const { data } = await apiClient.post<ApiSuccess<{ message: ChatMessage }>>(`/chat/conversations/${conversationId}/messages`, { content, ...(clientId ? { clientId } : {}) });
  return data.data.message;
}

export async function markConversationRead(conversationId: string): Promise<string> {
  const { data } = await apiClient.post<ApiSuccess<{ lastReadAt: string }>>(`/chat/conversations/${conversationId}/read`);
  return data.data.lastReadAt;
}
