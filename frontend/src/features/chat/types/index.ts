export type ChatMessageType = 'text' | 'listing_card' | 'system';

export interface ListingSnapshot {
	listingId: string;
	title: string;
	price: number;
	area: number;
	address: string;
	areaName: string;
	imageUrl: string;
	roomStatus: 'available' | 'full';
}

export interface ChatMessage {
	_id: string;
	clientId?: string;
	conversationId: string;
	senderId: string | null;
	senderType: string;
	content: string;
	type: ChatMessageType;
	listingSnapshot?: ListingSnapshot;
	createdAt: string;
}

export interface ChatConversation {
	_id: string;
	type: 'landlord' | 'roommate';
	participantIds: string[];
	listingId?: string;
	postId?: string;
	lastMessage?: { type: ChatMessageType; content: string; senderId?: string };
	lastMessageAt?: string;
	readState?: Array<{ userId: string; lastReadAt: string }>;
	otherParticipant: { id: string; name: string; status: 'active' | 'locked'; role: 'renter' | 'landlord' } | null;
	listing: { id: string; title: string; imageUrl: string; status: string; roomStatus: 'available' | 'full'; deleted: boolean; price?: number; area?: number; address?: string } | null;
	roommatePost?: { id: string; title: string; deleted: boolean } | null;
	unreadCount: number;
}

export interface ChatListResult {
	conversations: ChatConversation[];
	meta: { page: number; limit: number; total: number; unreadCount: number };
}
