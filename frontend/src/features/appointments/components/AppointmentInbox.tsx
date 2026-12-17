'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { PageContainer, PageHeader } from '@/components/layout/PageContainer';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { getLandlordListings } from '@/features/listings/api/listings.api';
import type { PublicListing } from '@/features/listings/types';
import { useAuthStore } from '@/store/authStore';
import { getAppointment } from '@/features/appointments/api/appointments.api';
import { useAppointments } from '@/features/appointments/hooks/useAppointments';
import { APPOINTMENT_PENDING_LIMIT } from '@/features/appointments/constants';
import type { AppointmentItem, AppointmentRole, AppointmentStatus, LandlordAppointmentTab, RenterAppointmentTab } from '@/features/appointments/types';
import { AppointmentCard } from './AppointmentCard';
import { AppointmentCardSkeleton } from './AppointmentCardSkeleton';

type Tab = RenterAppointmentTab | LandlordAppointmentTab;

const RENTER_TABS: Array<{ id: RenterAppointmentTab; label: string }> = [
  { id: 'action', label: 'Cần xử lý' }, { id: 'upcoming', label: 'Sắp tới' }, { id: 'done', label: 'Đã xong' }, { id: 'closed', label: 'Đã đóng' },
];
const LANDLORD_TABS: Array<{ id: LandlordAppointmentTab; label: string }> = [
  { id: 'response', label: 'Cần phản hồi' }, { id: 'upcoming', label: 'Sắp tới' }, { id: 'result', label: 'Cần chốt kết quả' }, { id: 'closed', label: 'Đã đóng' },
];

function statusNow(appointment: AppointmentItem, now: number): AppointmentStatus {
  if ((appointment.status === 'pending' || appointment.status === 'counter') && appointment.respondBy && new Date(appointment.respondBy).getTime() <= now) return 'expired';
  return appointment.status;
}

function itemTab(appointment: AppointmentItem, role: AppointmentRole, now: number): Tab {
  const status = statusNow(appointment, now);
  if (role === 'renter') {
    if (status === 'counter' || (status === 'confirmed' && new Date(appointment.time).getTime() <= now)) return 'action';
    if (status === 'pending' || (status === 'confirmed' && new Date(appointment.time).getTime() > now)) return 'upcoming';
    if (status === 'completed') return 'done';
    return 'closed';
  }
  if (status === 'pending') return 'response';
  if (status === 'counter' || (status === 'confirmed' && new Date(appointment.time).getTime() > now)) return 'upcoming';
  if (status === 'confirmed') return 'result';
  return 'closed';
}

function tabFromNotification(status: string | null, role: AppointmentRole, appointment?: AppointmentItem, now = Date.now()): Tab {
  if (appointment) return itemTab(appointment, role, now);
  if (role === 'renter') {
    if (status === 'pending') return 'upcoming';
    if (status === 'counter') return 'action';
    if (status === 'confirmed') return 'upcoming';
    if (status === 'completed') return 'done';
    return 'closed';
  }
  if (status === 'pending') return 'response';
  if (status === 'counter') return 'upcoming';
  if (status === 'confirmed') return 'upcoming';
  return 'closed';
}

function sortAppointments(items: AppointmentItem[], tab: Tab, role: AppointmentRole): AppointmentItem[] {
  return [...items].sort((a, b) => {
    if (role === 'landlord' && tab === 'response') return new Date(a.respondBy ?? a.time).getTime() - new Date(b.respondBy ?? b.time).getTime();
    if (tab === 'closed') return new Date(b.time).getTime() - new Date(a.time).getTime();
    return new Date(a.time).getTime() - new Date(b.time).getTime();
  });
}

function EmptyState({ role, tab }: { role: AppointmentRole; tab: Tab }) {
  const messages: Record<Tab, string> = {
    action: 'Bạn chưa có lịch cần xử lý.',
    upcoming: role === 'renter' ? 'Bạn chưa có lịch hẹn sắp tới.' : 'Chưa có lịch xem phòng sắp tới.',
    done: 'Bạn chưa có lịch đã xong.',
    closed: 'Bạn chưa có lịch đã đóng.',
    response: 'Hiện chưa có yêu cầu xem phòng cần phản hồi.',
    result: 'Chưa có lịch nào cần chốt kết quả.',
  };
  if (role === 'renter') return <section className="rounded-xl border border-gray-200 bg-white px-4 py-8 text-center text-[13px] text-gray-500"><p>{messages[tab]}</p></section>;
  return <section className="rounded-xl border border-dashed border-gray-300 bg-white px-5 py-12 text-center">
    <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-red-50 text-vinrent"><svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg></span>
    <p className="mt-4 text-sm font-bold text-gray-800">{messages[tab]}</p>
  </section>;
}

function SessionGate({ role, children }: { role: AppointmentRole; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const storedToken = token ?? localStorage.getItem('vinrent_token');
    const returnTo = `${pathname}${searchParams.size ? `?${searchParams.toString()}` : ''}`;

    if (user) {
      if (user.role !== role) {
        const destination = user.role === 'landlord' ? '/landlord/appointments' : user.role === 'renter' ? '/me/appointments' : user.role === 'cskh' ? '/cskh/conversations' : '/admin/listings';
        router.replace(destination);
      } else {
        setChecked(true);
      }
      return () => { active = false; };
    }

    if (!storedToken) {
      router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return () => { active = false; };
    }

    getCurrentUser().then((currentUser) => {
      if (!active) return;
      setSession(storedToken, currentUser);
      if (currentUser.role !== role) {
        router.replace(currentUser.role === 'landlord' ? '/landlord/appointments' : currentUser.role === 'renter' ? '/me/appointments' : currentUser.role === 'cskh' ? '/cskh/conversations' : '/admin/listings');
        return;
      }
      setChecked(true);
    }).catch(() => {
      if (!active) return;
      clearSession();
      router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
    });
    return () => { active = false; };
  }, [clearSession, pathname, role, router, searchParams, setSession, token, user]);

  if (!checked) return <><PublicNavigation /><PageContainer className={role === 'renter' ? undefined : 'mx-auto max-w-5xl px-4 py-10'}><div className="space-y-4"><AppointmentCardSkeleton compact={role === 'renter'} /></div></PageContainer></>;
  return <>{children}</>;
}

export function AppointmentInbox({ role }: { role: AppointmentRole }) {
  return <SessionGate role={role}><AppointmentWorkspace role={role} /></SessionGate>;
}

function AppointmentWorkspace({ role }: { role: AppointmentRole }) {
  const searchParams = useSearchParams();
  const refId = searchParams.get('refId');
  const deepLinkStatus = searchParams.get('status');
  const [listingFilter, setListingFilter] = useState('');
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [now, setNow] = useState(Date.now());
  const initialTab: Tab = role === 'renter' ? 'upcoming' : 'response';
  const [tab, setTab] = useState<Tab>(initialTab);
  const { appointments, total, tabCounts, loading, loadingMore, error, toast, busyId, hasMore, act, loadMore, reload, includeAppointment } = useAppointments(role, listingFilter || undefined, tab);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void reload(true);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  useEffect(() => {
    if (role !== 'landlord') return;
    getLandlordListings().then(setListings).catch(() => setListings([]));
  }, [role]);

  useEffect(() => {
    if (!deepLinkStatus) return;
    if (!refId) {
      setTab(tabFromNotification(deepLinkStatus, role));
      return;
    }
    let active = true;
    getAppointment(refId).then((targetAppointment) => {
      if (!active) return;
      includeAppointment(targetAppointment);
      setTab(tabFromNotification(deepLinkStatus, role, targetAppointment));
    }).catch(() => { if (active) setTab(tabFromNotification(deepLinkStatus, role)); });
    return () => { active = false; };
  }, [deepLinkStatus, includeAppointment, refId, role]);

  const items = useMemo(() => sortAppointments(appointments.filter((appointment) => itemTab(appointment, role, now) === tab), tab, role), [appointments, now, role, tab]);
  const tabs = role === 'renter' ? RENTER_TABS : LANDLORD_TABS;
  const pendingCount = tabCounts.waiting ?? appointments.filter((appointment) => ['pending', 'counter'].includes(appointment.status)).length;

  const onError = useCallback((message: string) => {
    window.dispatchEvent(new CustomEvent('vinrent:appointment-error', { detail: message }));
  }, []);

  return <>
    <PublicNavigation />
    <PageContainer className={role === 'renter' ? undefined : 'mx-auto w-full max-w-5xl px-4 pb-14 pt-7 sm:px-6 sm:pt-9'}>
      {role === 'renter' ? <PageHeader title="Lịch hẹn" action={<Link href="/search" className="text-[12px] font-bold text-vinrent hover:underline">Tìm thêm phòng →</Link>} subtitle={<>Đang chờ: {pendingCount}/{APPOINTMENT_PENDING_LIMIT} lịch · Chủ trọ có 24 giờ để phản hồi</>} /> : <header className="border-b border-gray-200 pb-5">
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-vinrent">Vinrent · Quản lý cuộc hẹn</p>
        <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-ink">Lịch hẹn xem phòng</h1>
            <p className="mt-2 text-xs text-gray-500">Danh sách chỉ hiển thị người thuê và tin thuộc tài khoản của bạn.</p>
          </div>
          {role === 'landlord' && <label className="block w-full sm:max-w-xs"><span className="sr-only">Lọc lịch theo tin đăng</span><select aria-label="Lọc lịch theo tin đăng" value={listingFilter} onChange={(event) => setListingFilter(event.target.value)} className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100"><option value="">Tất cả tin đăng</option>{listings.map((listing) => <option key={listing._id} value={listing._id}>{listing.title}</option>)}</select></label>}
        </div>
      </header>}

      <div className={`${role === 'renter' ? 'flex gap-2 overflow-x-auto' : 'mt-5 flex gap-1 overflow-x-auto border-b border-gray-200'}`} role="tablist" aria-label="Lọc lịch hẹn">
        {tabs.map((item) => <button key={item.id} id={`appointment-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls="appointment-list" onClick={() => setTab(item.id)} className={role === 'renter' ? `inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${tab === item.id ? 'bg-red-50 text-vinrent' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'}` : `inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${tab === item.id ? 'border-vinrent text-vinrent' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
          {item.label}<span className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10px] ${tab === item.id ? 'bg-red-50 text-vinrent' : 'bg-gray-100 text-gray-500'}`}>{tabCounts[item.id] ?? 0}</span>
        </button>)}
      </div>

      {error && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"><span>{error}</span><button type="button" onClick={() => void reload()} className="min-h-9 rounded-md border border-red-200 bg-white px-3 font-bold text-red-800 hover:bg-red-100">Thử lại</button></div>}
      {toast && <p role="status" aria-live="polite" className="fixed right-4 top-[82px] z-[1150] max-w-sm rounded-lg border border-green-200 bg-white px-4 py-3 text-xs font-bold text-green-800 shadow-lg">{toast}</p>}

      <section id="appointment-list" role="tabpanel" aria-labelledby={`appointment-tab-${tab}`} className={`mt-4 ${role === 'renter' ? 'space-y-4' : 'space-y-3'}`}>
        {loading ? <>{[0, 1, 2].map((item) => <AppointmentCardSkeleton key={item} compact={role === 'renter'} />)}</> : items.length === 0 ? <EmptyState role={role} tab={tab} /> : items.map((appointment) => <AppointmentCard key={appointment._id} appointment={appointment} role={role} now={now} busy={busyId === appointment._id} highlighted={appointment._id === refId} onAction={act} onError={onError} />)}
      </section>
      {!loading && hasMore && <div className="mt-5 text-center"><button type="button" disabled={loadingMore} onClick={loadMore} className="min-h-10 rounded-lg border border-gray-200 bg-white px-5 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent disabled:opacity-50">{loadingMore ? 'Đang tải...' : `Xem thêm (${Math.max(0, total - appointments.length)})`}</button></div>}
    </PageContainer>
    <AppointmentActionErrorToast />
  </>;
}

function AppointmentActionErrorToast() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    const onError = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setMessage(detail);
      window.setTimeout(() => setMessage(''), 3500);
    };
    window.addEventListener('vinrent:appointment-error', onError);
    return () => window.removeEventListener('vinrent:appointment-error', onError);
  }, []);
  return message ? <p role="status" className="fixed bottom-4 right-4 z-[1150] max-w-sm rounded-lg border border-red-200 bg-white px-4 py-3 text-xs font-semibold text-red-700 shadow-lg">{message}</p> : null;
}