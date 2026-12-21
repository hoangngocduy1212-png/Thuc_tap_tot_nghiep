import { create } from 'zustand';
import type { NotificationItem } from '@/features/notifications/types';

interface NotificationState {
	notifications: NotificationItem[];
	unreadCount: number;
	setNotifications: (notifications: NotificationItem[], unreadCount: number) => void;
	addNotification: (notification: NotificationItem) => void;
	markRead: (id: string) => void;
	markAllRead: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
	notifications: [],
	unreadCount: 0,
	setNotifications: (notifications, unreadCount) => set({ notifications, unreadCount }),
	addNotification: (notification) => set((state) => {
		const alreadyReceived = state.notifications.some((item) => item._id === notification._id);
		return {
			notifications: [notification, ...state.notifications.filter((item) => item._id !== notification._id)].slice(0, 20),
			unreadCount: state.unreadCount + (!alreadyReceived && !notification.read ? 1 : 0),
		};
	}),
	markRead: (id) => set((state) => {
		const item = state.notifications.find((notification) => notification._id === id);
		if (!item || item.read) return state;
		return {
			notifications: state.notifications.map((notification) => notification._id === id ? { ...notification, read: true } : notification),
			unreadCount: Math.max(0, state.unreadCount - 1),
		};
	}),
	markAllRead: () => set((state) => ({
		notifications: state.notifications.map((notification) => ({ ...notification, read: true })),
		unreadCount: 0,
	})),
}));
