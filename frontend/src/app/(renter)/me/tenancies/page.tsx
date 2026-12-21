'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { AccountEmptyState, AccountPageHeader, PageContainer } from '@/components/layout/PageContainer';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { acceptTenancy, declineTenancy, getMyTenancies, type RenterTenancy } from '@/features/tenancies/api/tenancies.api';
import { useAuthStore } from '@/store/authStore';
import Image from 'next/image';

function TenantCard({ tenancy, pending = false, busy, onAccept, onDecline }: { tenancy: RenterTenancy; pending?: boolean; busy: boolean; onAccept?: () => void; onDecline?: () => void }) {
  const listing = tenancy.listing;
  if (!listing) return <section className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">Thông tin phòng không còn khả dụng.</section>;
  const unavailable = listing.status === 'hidden' || listing.status === 'locked' || listing.status === 'draft' || listing.status === 'pending';
  return <article className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex gap-3 sm:gap-4">
      {listing.thumbnail ? <Link href={`/listings/${listing._id}`} className="relative h-24 w-28 shrink-0 overflow-hidden rounded-lg bg-gray-100"><Image src={listing.thumbnail} fill sizes="112px" alt={listing.title} className="object-cover" /></Link> : <span className="grid h-24 w-28 shrink-0 place-items-center rounded-lg bg-gray-100 text-xs text-gray-400">Không có ảnh</span>}
      <div className="min-w-0 flex-1">
        {listing.status === 'active' || !unavailable ? <Link href={`/listings/${listing._id}`} className="block truncate text-[15px] font-extrabold text-ink hover:text-vinrent">{listing.title}</Link> : <p className="truncate text-[15px] font-extrabold text-ink">{listing.title}</p>}
        <p className="mt-1 text-xs text-gray-500">{listing.address || 'Chưa cập nhật địa chỉ'}</p>
        <p className="mt-2 text-[13px] font-bold text-vinrent">{listing.price?.toLocaleString('vi-VN')} đ / tháng</p>
        {tenancy.respondedAt && <p className="mt-1 text-[11px] text-gray-500">Xác nhận từ ngày {new Date(tenancy.respondedAt).toLocaleDateString('vi-VN')}</p>}
        {unavailable && <p className="mt-2 rounded-md bg-gray-50 px-2 py-1.5 text-[11px] font-semibold text-gray-600">Tin {listing.status === 'locked' ? 'đang bị khóa' : 'đang ẩn'} · Thông tin tóm tắt</p>}
      </div>
    </div>
    {pending && <div className="mt-4 flex gap-2 border-t border-gray-100 pt-4"><button type="button" disabled={busy} onClick={onAccept} className="h-10 flex-1 rounded-lg bg-vinrent text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50">Đồng ý</button><button type="button" disabled={busy} onClick={onDecline} className="h-10 flex-1 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Từ chối</button></div>}
  </article>;
}

export default function RenterTenanciesPage() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<RenterTenancy[]>([]);
  const [active, setActive] = useState<RenterTenancy[]>([]);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    const storedToken = token ?? localStorage.getItem('vinrent_token');
    if (user) { setChecked(true); return; }
    if (!storedToken) { router.replace('/login?returnTo=%2Fme%2Ftenancies'); return; }
    getCurrentUser().then((current) => { setSession(storedToken, current); setChecked(true); }).catch(() => { clearSession(); router.replace('/login?returnTo=%2Fme%2Ftenancies'); });
  }, [clearSession, router, setSession, token, user]);

  async function reload() {
    setLoading(true); setError('');
    try {
      const result = await getMyTenancies();
      setPending(result.pending); setActive(result.active);
      if (result.pending.length === 0 && result.active.length === 1) router.replace(`/listings/${result.active[0].listingId}`);
    } catch { setError('Không thể tải phòng đang thuê. Vui lòng thử lại.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { if (checked) void reload(); }, [checked]);

  async function accept(id: string) {
    setBusyId(id); setError('');
    try { await acceptTenancy(id); await reload(); } catch { setError('Không thể đồng ý lời mời. Vui lòng thử lại.'); } finally { setBusyId(''); }
  }
  async function decline(id: string) {
    setBusyId(id); setError('');
    try { await declineTenancy(id); await reload(); } catch { setError('Không thể từ chối lời mời. Vui lòng thử lại.'); } finally { setBusyId(''); }
  }

  if (!checked) return <><PublicNavigation /><PageContainer><div className="h-40 animate-pulse rounded-xl bg-gray-100" /></PageContainer></>;

  return <><PublicNavigation /><PageContainer className="mx-auto w-full max-w-[1320px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
    <AccountPageHeader eyebrow={user?.role === 'renter' ? 'TÀI KHOẢN NGƯỜI THUÊ' : 'TÀI KHOẢN'} title="Phòng đang thuê" subtitle="Lời mời đang chờ và phòng bạn đang thuê" />
    {error && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"><span>{error}</span><button type="button" onClick={() => void reload()} className="min-h-9 rounded-md border border-red-200 bg-white px-3 font-bold">Thử lại</button></div>}
    {loading ? <div className="grid gap-3 sm:grid-cols-2"><div className="h-36 animate-pulse rounded-xl bg-gray-100" /><div className="h-36 animate-pulse rounded-xl bg-gray-100" /></div> : <>
      {pending.length > 0 && <section className="mb-6"><p className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Lời mời đang chờ</p><div className="grid gap-3 sm:grid-cols-2">{pending.map((item) => <TenantCard key={item._id} tenancy={item} pending busy={busyId === item._id} onAccept={() => void accept(item._id)} onDecline={() => void decline(item._id)} />)}</div></section>}
      {active.length > 0 && (pending.length > 0 || active.length > 1) && <section><p className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Phòng đang thuê</p><div className="grid gap-3 sm:grid-cols-2">{active.map((item) => <TenantCard key={item._id} tenancy={item} busy={false} />)}</div></section>}
      {pending.length === 0 && active.length === 0 && <><AccountEmptyState title="Bạn chưa có phòng đang thuê" /><Link href="/search" className="mx-auto mt-4 flex h-10 w-fit items-center rounded-lg bg-vinrent px-4 text-xs font-bold text-white">Tìm phòng</Link></>}
    </>}
  </PageContainer></>;
}
