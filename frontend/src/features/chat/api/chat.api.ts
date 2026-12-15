import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';

export async function openLandlordConversation(listingId: string): Promise<{ id: string }> {
  const { data } = await apiClient.post<ApiSuccess<{ conversation: { _id: string } }>>('/chat/conversations/landlord', { listingId });
  return { id: data.data.conversation._id };
}
