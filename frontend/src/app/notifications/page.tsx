'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getNotifications, markNotificationRead } from '@/features/notifications/api/notifications.api';
import { NOTIFICATION_TYPE_LABELS, type NotificationItem } from '@/features/notifications/types';
import { useAuthStore } from '@/store/authStore';
import { useNotificationStore } from '@/store/notificationStore';

export default function NotificationsPage() {
  const router = useRouter();
  const role = useAuthStore((state) => state.user?.role);
  const setNotifications = useNotificationStore((state) => state.setNotifications);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getNotifications(100).then((result) => {
      setItems(result.notifications);
      setNotifications(result.notifications, result.unreadCount);
    }).finally(() => setLoading(false));
  }, [setNotifications]);

  async function open(item: NotificationItem) {
    if (!item.read) {
      await markNotificationRead(item._id).catch(() => undefined);
    }
    if (item.refType === 'appointment' && item.refId && (role === 'renter' || role === 'landlord')) {
      router.push(`${role === 'landlord' ? '/landlord/appointments' : '/me/appointments'}?status=${encodeURIComponent(item.refStatus ?? 'all')}&refId=${encodeURIComponent(item.refId)}`);
    }
  }

  return <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
    <h1 className="border-b border-gray-200 pb-5 text-2xl font-extrabold text-gray-950">Thông báo</h1>
    {loading ? <p className="py-10 text-center text-sm text-gray-500">Đang tải...</p> : items.length === 0 ? <p className="py-10 text-center text-sm text-gray-500">Chưa có thông báo.</p> : <div className="divide-y divide-gray-200">
      {items.map((item) => <button key={item._id} type="button" onClick={() => void open(item)} className={`block w-full px-3 py-4 text-left hover:bg-gray-50 ${item.read ? '' : 'bg-red-50/40'}`}>
        <span className="flex items-center gap-2"><span className="text-sm font-bold text-gray-900">{item.title || NOTIFICATION_TYPE_LABELS[item.type]}</span>{!item.read && <span className="h-2 w-2 rounded-full bg-vinrent" />}</span>
        <span className="mt-1 block text-sm leading-6 text-gray-600">{item.message}</span>
        <span className="mt-1 block text-xs text-gray-400">{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(item.createdAt))}</span>
      </button>)}
    </div>}
  </main>;
}
