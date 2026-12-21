import { describe, expect, it } from 'vitest';
import { mergeChatMessages, type LocalChatMessage } from '../../../frontend/src/features/chat/messageState';

function message(overrides: Partial<LocalChatMessage> = {}): LocalChatMessage {
  return {
    _id: 'server-id',
    conversationId: 'conversation-id',
    clientId: 'client-id',
    senderId: 'sender-id',
    senderType: 'user',
    content: 'Xin chào',
    type: 'text',
    createdAt: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

describe('chat message reconciliation', () => {
  it('keeps one confirmed message when the socket event is delivered twice', () => {
    const socketMessage = message();
    const result = mergeChatMessages([], [socketMessage, socketMessage]);
    expect(result).toHaveLength(1);
    expect(result[0]._id).toBe('server-id');
  });

  it('replaces an optimistic message without changing its client identity', () => {
    const optimistic = message({ _id: 'temp-id', delivery: 'sending', retryContent: 'Xin chào' });
    const confirmed = message({ _id: 'server-id', delivery: 'sent' });
    const result = mergeChatMessages([optimistic], [confirmed]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ _id: 'server-id', clientId: 'client-id', delivery: 'sent' });
  });
});