'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getNotifications, markNotificationRead } from '@/features/notifications/api/notifications.api';
import { NOTIFICATION_TYPE_ICONS, NOTIFICATION_TYPE_LABELS, type NotificationItem } from '@/features/notifications/types';
import { connectNotificationSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useNotificationStore } from '@/store/notificationStore';

type Role = 'renter' | 'landlord';

function Icon({ type }: { type: NotificationItem['type'] }) {
	const icon = NOTIFICATION_TYPE_ICONS[type];
	const paths = {
		calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
		clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
		check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
		message: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6a7.5 7.5 0 1 1 17-3.5Z" /><path d="M8 11h8M8 14h5" /></>,
		bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
	};
	return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[icon]}</svg>;
}

function notificationHref(notification: NotificationItem, role: Role): string {
	if (notification.type === 'chat_new_message' && notification.refType === 'conversation' && notification.refId) {
		return `${role === 'landlord' ? '/landlord/chat' : '/me/chat'}/${notification.refId}`;
	}
	if (notification.refType === 'appointment' && notification.refId) {
		const status = notification.refStatus ?? 'all';
		return `${role === 'landlord' ? '/landlord/appointments' : '/me/appointments'}?status=${encodeURIComponent(status)}&refId=${encodeURIComponent(notification.refId)}`;
	}
	return '/notifications';
}

export function NotificationBell({ role }: { role: Role }) {
	const router = useRouter();
	const token = useAuthStore((state) => state.token);
	const notifications = useNotificationStore((state) => state.notifications);
	const unreadCount = useNotificationStore((state) => state.unreadCount);
	const setNotifications = useNotificationStore((state) => state.setNotifications);
	const addNotification = useNotificationStore((state) => state.addNotification);
	const markRead = useNotificationStore((state) => state.markRead);
	const [open, setOpen] = useState(false);
	const [loading, setLoading] = useState(false);

	const refresh = useCallback(async () => {
		setLoading(true);
		try {
			const result = await getNotifications({ limit: 20 });
			setNotifications(result.notifications, result.unreadCount);
		} catch {
			return;
		} finally {
			setLoading(false);
		}
	}, [setNotifications]);

	useEffect(() => {
		if (!token) return;
		void refresh();
		const socket = connectNotificationSocket(token);
		const onNotificationNew = (notification: NotificationItem) => addNotification(notification);
		socket.on('notification:new', onNotificationNew);
		const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
		window.addEventListener('focus', onFocus);
		return () => {
			socket.off('notification:new', onNotificationNew);
			window.removeEventListener('focus', onFocus);
		};
	}, [token, addNotification, refresh]);

	async function openNotification(notification: NotificationItem) {
		setOpen(false);
		if (!notification.read) {
			markRead(notification._id);
			void markNotificationRead(notification._id).catch(() => undefined);
		}
		router.push(notificationHref(notification, role));
	}

	return <div className="relative">
		<button type="button" aria-label={`Thông báo, ${unreadCount} chưa đọc`} title="Thông báo" onClick={() => { setOpen((value) => !value); if (!open) void refresh(); }} className="relative grid h-9 w-9 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-vinrent">
			<Icon type="appointment_reminder" />
			{unreadCount > 0 && <span className="absolute -right-1 -top-1 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-vinrent px-1 text-[10px] font-bold text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
		</button>
		{open && <>
			<button type="button" aria-label="Đóng thông báo" onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
			<section className="absolute right-0 top-11 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl" aria-label="Thông báo">
				<header className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
					<strong className="text-sm text-gray-900">Thông báo</strong>
					<button type="button" onClick={() => router.push('/notifications')} className="text-xs font-semibold text-vinrent hover:underline">Xem tất cả</button>
				</header>
				<div className="max-h-[min(70vh,28rem)] overflow-y-auto">
					{loading && notifications.length === 0 ? <p className="px-4 py-6 text-center text-sm text-gray-500">Đang tải...</p> : notifications.length === 0 ? <p className="px-4 py-6 text-center text-sm text-gray-500">Chưa có thông báo</p> : notifications.slice(0, 10).map((notification) => <button key={notification._id} type="button" onClick={() => void openNotification(notification)} className={`flex w-full gap-3 border-b border-gray-100 px-4 py-3 text-left transition hover:bg-gray-50 ${notification.read ? 'bg-white' : 'bg-red-50/50'}`}>
						<span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-600"><Icon type={notification.type} /></span>
						<span className="min-w-0 flex-1">
							<span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-bold text-gray-900">{notification.title || NOTIFICATION_TYPE_LABELS[notification.type]}</span>{!notification.read && <span className="h-2 w-2 shrink-0 rounded-full bg-vinrent" />}</span>
							<span className="mt-1 block text-xs leading-5 text-gray-600">{notification.message}</span>
							<span className="mt-1 block text-[10px] text-gray-400">{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(notification.createdAt))}</span>
						</span>
					</button>)}
				</div>
			</section>
		</>}
	</div>;
}
