import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { NotificationItem } from '../types';

export async function getNotifications(limit = 10): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  const { data } = await apiClient.get<ApiSuccess<{ notifications: NotificationItem[]; unreadCount: number }>>('/notifications', { params: { limit } });
  return data.data;
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiClient.post(`/notifications/${id}/read`);
}