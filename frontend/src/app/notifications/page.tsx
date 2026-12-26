'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { AccountEmptyState, AccountPageHeader, PageContainer, PillTabs } from '@/components/layout/PageContainer';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import type { AuthRole } from '@/features/auth/types';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '@/features/notifications/api/notifications.api';
import { NOTIFICATION_TYPE_ICONS, NOTIFICATION_TYPE_LABELS, type NotificationItem } from '@/features/notifications/types';
import { connectNotificationSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useNotificationStore } from '@/store/notificationStore';

type Tab = 'all' | 'unread' | 'read';

const ROLE_LABELS: Record<AuthRole, string> = {
  renter: 'TÀI KHOẢN NGƯỜI THUÊ',
  landlord: 'TÀI KHOẢN CHỦ TRỌ',
  cskh: 'TÀI KHOẢN CSKH',
  admin: 'TÀI KHOẢN QUẢN TRỊ VIÊN',
};

function NotificationIcon({ type }: { type: NotificationItem['type'] }) {
  const icon = NOTIFICATION_TYPE_ICONS[type];
  const paths = {
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
    message: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6a7.5 7.5 0 1 1 17-3.5Z" /><path d="M8 11h8M8 14h5" /></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  };
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[icon]}</svg>;
}

function relativeTime(createdAt: string) {
  const date = new Date(createdAt);
  const diff = Date.now() - date.getTime();
  if (diff >= 0 && diff < 24 * 60 * 60 * 1000) {
    const minutes = Math.max(1, Math.floor(diff / 60000));
    if (minutes < 60) return `${minutes} phút trước`;
    const hours = Math.floor(minutes / 60);
    return `${hours} giờ trước`;
  }
  const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
  const day = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
  return `${time}, ${day.replace(/\u200e/g, '')}`;
}

function notificationHref(notification: NotificationItem, role: AuthRole): string {
  if (notification.type === 'chat_new_message' && notification.refType === 'conversation' && notification.refId) {
    return `${role === 'landlord' ? '/landlord/chat' : role === 'renter' ? '/me/chat' : role === 'cskh' ? '/cskh/conversations' : '/admin/listings'}/${notification.refId}`;
  }
  if (notification.refType === 'appointment' && notification.refId && (role === 'renter' || role === 'landlord')) {
    return `${role === 'landlord' ? '/landlord/appointments' : '/me/appointments'}?status=${encodeURIComponent(notification.refStatus ?? 'all')}&refId=${encodeURIComponent(notification.refId)}`;
  }
  if (notification.refType === 'listing' && notification.refId) {
    if (role === 'admin') return '/admin/listings';
    if (role === 'landlord' && ['listing_rejected', 'listing_revision_rejected'].includes(notification.type)) return `/landlord/listings/${notification.refId}/edit`;
    if (role === 'landlord') return `/landlord/listings/${notification.refId}/edit`;
    return `/listings/${notification.refId}`;
  }
  if (notification.refType === 'tenancy') return role === 'landlord' ? '/landlord/tenants' : '/me/tenancies';
  if (notification.refType === 'review') return role === 'renter' ? '/me/reviews' : '/landlord/listings';
  if (notification.refType === 'report') return role === 'cskh' ? '/cskh/reports' : role === 'admin' ? '/admin/reports' : '/notifications';
  if (notification.refType === 'roommate') return notification.refId ? `/roommates/${notification.refId}` : '/roommates';
  if (notification.refType === 'conversation') return role === 'landlord' ? '/landlord/chat' : role === 'renter' ? '/me/chat' : role === 'cskh' ? '/cskh/conversations' : '/notifications';
  return '/notifications';
}

function NotificationCardSkeleton() {
  return <div className="flex gap-3 rounded-xl border border-gray-200 bg-white p-4" aria-hidden="true">
    <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-gray-100" />
    <div className="flex-1 space-y-2"><div className="h-4 w-2/5 animate-pulse rounded bg-gray-100" /><div className="h-3 w-full animate-pulse rounded bg-gray-100" /><div className="h-3 w-24 animate-pulse rounded bg-gray-100" /></div>
  </div>;
}

export default function NotificationsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const setNotifications = useNotificationStore((state) => state.setNotifications);
  const addNotification = useNotificationStore((state) => state.addNotification);
  const markStoreRead = useNotificationStore((state) => state.markRead);
  const markStoreAllRead = useNotificationStore((state) => state.markAllRead);

  const [checked, setChecked] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, unread: 0, read: 0 });

  useEffect(() => {
    const storedToken = token ?? localStorage.getItem('vinrent_token');
    const returnTo = `${pathname}`;
    if (user) { setChecked(true); return; }
    if (!storedToken) { router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`); return; }
    getCurrentUser().then((currentUser) => { setSession(storedToken, currentUser); setChecked(true); }).catch(() => { clearSession(); router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`); });
  }, [clearSession, pathname, router, setSession, token, user]);

  const reload = useCallback(async (selectedTab: Tab = tab) => {
    setLoading(true);
    setError('');
    try {
      const result = await getNotifications({ page: 1, limit: 20, ...(selectedTab === 'all' ? {} : { unread: selectedTab === 'unread' ? 'true' as const : 'false' as const }) });
      setItems(result.notifications);
      setPage(1);
      setTotal(result.meta.total);
      setCounts({ all: result.meta.allCount ?? result.meta.total, unread: result.meta.unreadCount, read: result.meta.readCount ?? 0 });
      setNotifications(result.notifications, result.meta.unreadCount);
    } catch {
      setError('Không thể tải thông báo. Vui lòng thử lại.');
    } finally { setLoading(false); }
  }, [setNotifications, tab]);

  useEffect(() => { if (checked) void reload(tab); }, [checked, reload, tab]);

  useEffect(() => {
    if (!token) return;
    const socket = connectNotificationSocket(token);
    const onNew = (notification: NotificationItem) => {
      addNotification(notification);
      if (tab === 'read') return;
      setItems((current) => current.some((item) => item._id === notification._id) ? current : [notification, ...current].slice(0, 20));
      setCounts((current) => ({ all: current.all + 1, unread: notification.read ? current.unread : current.unread + 1, read: notification.read ? current.read + 1 : current.read }));
    };
    socket.on('notification:new', onNew);
    return () => { socket.off('notification:new', onNew); };
  }, [addNotification, tab, token]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const result = await getNotifications({ page: nextPage, limit: 20, ...(tab === 'all' ? {} : { unread: tab === 'unread' ? 'true' as const : 'false' as const }) });
      setItems((current) => [...current, ...result.notifications.filter((item) => !current.some((existing) => existing._id === item._id))]);
      setPage(nextPage);
      setTotal(result.meta.total);
    } catch { setError('Không thể tải thêm thông báo. Vui lòng thử lại.'); } finally { setLoadingMore(false); }
  }, [loadingMore, page, tab]);

  async function openNotification(item: NotificationItem) {
    if (!item.read) {
      markStoreRead(item._id);
      if (tab === 'unread') {
        setItems((current) => current.filter((currentItem) => currentItem._id !== item._id));
        setCounts((current) => ({ ...current, unread: Math.max(0, current.unread - 1), read: current.read + 1 }));
        setTotal((current) => Math.max(0, current - 1));
      }
      await markNotificationRead(item._id).catch(() => undefined);
    }
    router.push(notificationHref(item, user?.role ?? 'renter'));
  }

  async function markAllRead() {
    markStoreAllRead();
    setCounts((current) => ({ ...current, unread: 0, read: current.all }));
    if (tab === 'unread') setItems([]);
    await markAllNotificationsRead().catch(() => undefined);
    await reload(tab);
  }

  const unreadCount = counts.unread;
  const tabs = useMemo(() => [
    { id: 'all' as Tab, label: 'Tất cả', count: counts.all },
    { id: 'unread' as Tab, label: 'Chưa đọc', count: counts.unread },
    { id: 'read' as Tab, label: 'Đã đọc', count: counts.read },
  ], [counts]);

  const emptyText = tab === 'unread' ? 'Bạn đã đọc hết thông báo.' : tab === 'read' ? 'Chưa có thông báo đã đọc.' : 'Chưa có thông báo.';

  if (!checked) return <><PublicNavigation /><PageContainer><div className="space-y-3">{[0, 1, 2].map((item) => <NotificationCardSkeleton key={item} />)}</div></PageContainer></>;

  return <>
    <PublicNavigation />
    <PageContainer className="mx-auto w-full max-w-[1320px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
      <AccountPageHeader
        eyebrow={ROLE_LABELS[user?.role ?? 'renter']}
        title="Thông báo"
        subtitle={<>Chưa đọc: {unreadCount} thông báo</>}
        action={unreadCount > 0 ? <button type="button" onClick={() => void markAllRead()} className="shrink-0 text-[12px] font-bold text-vinrent hover:underline">Đánh dấu tất cả đã đọc</button> : undefined}
      />

      <PillTabs tabs={tabs} value={tab} onChange={(value) => { setTab(value); setItems([]); setError(''); }} ariaLabel="Lọc thông báo" />

      {error && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"><span>{error}</span><button type="button" onClick={() => void reload(tab)} className="min-h-9 rounded-md border border-red-200 bg-white px-3 font-bold text-red-800 hover:bg-red-100">Thử lại</button></div>}

      <section id="notification-list" role="tabpanel" className="mt-4 space-y-3">
        {loading ? <>{[0, 1, 2].map((item) => <NotificationCardSkeleton key={item} />)}</> : items.length === 0 ? <AccountEmptyState title={emptyText} /> : items.map((item) => <button key={item._id} type="button" onClick={() => void openNotification(item)} className={`flex w-full gap-3 rounded-xl border p-4 text-left transition sm:gap-4 ${item.read ? 'border-gray-200 bg-white hover:border-red-200' : 'border-red-100 bg-red-50/40 hover:border-red-200'}`}>
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${item.read ? 'bg-gray-100 text-gray-600' : 'bg-red-100 text-vinrent'}`}><NotificationIcon type={item.type} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-start justify-between gap-3">
              <span className="text-sm font-extrabold leading-5 text-gray-950">{item.title || NOTIFICATION_TYPE_LABELS[item.type]}</span>
              {!item.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-vinrent" aria-label="Chưa đọc" />}
            </span>
            <span className="mt-1 block text-sm leading-6 text-gray-600">{item.message}</span>
            <span className="mt-1 block text-[11px] text-gray-400">{relativeTime(item.createdAt)}</span>
          </span>
        </button>)}
      </section>

      {!loading && items.length < total && <div className="mt-5 text-center"><button type="button" disabled={loadingMore} onClick={() => void loadMore()} className="min-h-10 rounded-lg border border-gray-200 bg-white px-5 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent disabled:opacity-50">{loadingMore ? 'Đang tải...' : `Xem thêm (${Math.max(0, total - items.length)})`}</button></div>}
    </PageContainer>
  </>;
}
