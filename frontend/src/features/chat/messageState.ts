import type { ChatMessage } from './types';

export type LocalChatMessage = ChatMessage & { delivery?: 'sending' | 'sent' | 'failed'; retryContent?: string };

export function mergeChatMessages(current: LocalChatMessage[], incoming: LocalChatMessage[]): LocalChatMessage[] {
  const merged = new Map<string, LocalChatMessage>();
  for (const message of [...current, ...incoming]) {
    const identity = message.clientId ? `client:${message.clientId}` : `message:${message._id}`;
    const existing = merged.get(identity);
    merged.set(identity, { ...existing, ...message, delivery: message.delivery ?? existing?.delivery });
  }
  return [...merged.values()];
}