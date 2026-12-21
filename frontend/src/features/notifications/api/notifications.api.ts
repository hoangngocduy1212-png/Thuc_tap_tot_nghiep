import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { NotificationItem } from '../types';

export interface NotificationResult {
  notifications: NotificationItem[];
  unreadCount: number;
  meta: {
    page: number;
    limit: number;
    total: number;
    unreadCount: number;
    readCount?: number;
    allCount?: number;
  };
}

export async function getNotifications(params: { page?: number; limit?: number; unread?: 'true' | 'false' } = {}): Promise<NotificationResult> {
  const { data } = await apiClient.get<ApiSuccess<{ notifications: NotificationItem[]; unreadCount: number }> & { meta?: NotificationResult['meta'] }>('/notifications', { params });
  const payload = data.data;
  return {
    ...payload,
    meta: data.meta ?? { page: params.page ?? 1, limit: params.limit ?? 20, total: payload.notifications.length, unreadCount: payload.unreadCount },
  };
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiClient.post(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.post('/notifications/read-all');
}