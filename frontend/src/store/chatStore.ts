import { create } from 'zustand';
import type { ChatConversation } from '@/features/chat/types';

interface ChatState {
	conversations: ChatConversation[];
	unreadCount: number;
	setInbox: (conversations: ChatConversation[], unreadCount: number) => void;
	appendInbox: (conversations: ChatConversation[]) => void;
	setUnreadCount: (unreadCount: number) => void;
	upsertConversation: (conversation: ChatConversation) => void;
	updateConversationReadState: (conversationId: string, userId: string, lastReadAt: string) => void;
	updateConversationPreview: (conversationId: string, lastMessage: NonNullable<ChatConversation['lastMessage']>, lastMessageAt: string) => void;
	markConversationRead: (conversationId: string) => void;
}

export const useChatStore = create<ChatState>((set) => ({
	conversations: [],
	unreadCount: 0,
	setInbox: (conversations, unreadCount) => set({ conversations, unreadCount }),
	appendInbox: (conversations) => set((state) => {
		const merged = new Map(state.conversations.map((conversation) => [conversation._id, conversation]));
		conversations.forEach((conversation) => merged.set(conversation._id, conversation));
		return { conversations: [...merged.values()] };
	}),
	setUnreadCount: (unreadCount) => set({ unreadCount }),
	upsertConversation: (conversation) => set((state) => ({
		conversations: [conversation, ...state.conversations.filter((item) => item._id !== conversation._id)],
	})),
	updateConversationReadState: (conversationId, userId, lastReadAt) => set((state) => ({
		conversations: state.conversations.map((item) => item._id === conversationId
			? { ...item, readState: [...(item.readState ?? []).filter((read) => read.userId !== userId), { userId, lastReadAt }] }
			: item),
	})),
	updateConversationPreview: (conversationId, lastMessage, lastMessageAt) => set((state) => {
		if (!state.conversations.some((item) => item._id === conversationId)) return state;
		return {
			conversations: state.conversations
				.map((item) => item._id === conversationId ? { ...item, lastMessage, lastMessageAt } : item)
				.sort((left, right) => new Date(right.lastMessageAt ?? 0).getTime() - new Date(left.lastMessageAt ?? 0).getTime()),
		};
	}),
	markConversationRead: (conversationId) => set((state) => {
		const wasUnread = state.conversations.find((item) => item._id === conversationId)?.unreadCount ?? 0;
		if (wasUnread === 0) return state;
		return {
			unreadCount: Math.max(0, state.unreadCount - wasUnread),
			conversations: state.conversations.map((item) => item._id === conversationId ? { ...item, unreadCount: 0 } : item),
		};
	}),
}));
