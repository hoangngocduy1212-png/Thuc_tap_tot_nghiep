'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import ClientLeafletMap from '@/components/map/ClientLeafletMap';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { ListingCard } from '@/features/listings/components/ListingCard';
import { useAuthStore } from '@/store/authStore';
import { getSavedListingIds, isListingSaved, saveListing, unsaveListing } from '@/features/saved/api/saved.api';
import axios from 'axios';
import { getLandlordListing, getListingSlots, getListingDirections, getListingReviews, getListingReviewEligibility, getPublicListing, getSimilarListings, recordCallClick, setLandlordListingVisibility, updateLandlordRoomStatus } from '@/features/listings/api/listings.api';
import type { ListingReview, PublicListing } from '@/features/listings/types';
import { createAppointment, getMyAppointments, type AppointmentSummary } from '@/features/appointments/api/appointments.api';
import { createListingReview, updateReview } from '@/features/reviews/api/reviews.api';
import { createReport } from '@/features/reports/api/reports.api';
import { AMENITY_CODES, AMENITY_LABELS, APPOINTMENT_PENDING_LIMIT, APPOINTMENT_SLOT_END_HOUR, APPOINTMENT_SLOT_MINUTES, APPOINTMENT_SLOT_START_HOUR, FEATURE_LABELS, LISTING_STATUS_LABELS } from '@/features/listings/constants';

const fallbackImage = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85';

function Icon({ name, size = 18 }: { name: 'bookmark' | 'share' | 'phone' | 'chat' | 'calendar' | 'back' | 'location' | 'star'; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    bookmark: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
    share: <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="M8.2 10.9l7.6-4.8M8.2 13.1l7.6 4.8" /></>,
    phone: <path d="M7.2 3.5l3 4-2 2.1c1.4 3.1 3.1 4.8 6.2 6.2l2.1-2 4 3c-.5 2-1.8 3.2-3.8 3.2C9.4 20 4 14.6 4 7.3c0-2 1.2-3.3 3.2-3.8Z" />,
    chat: <path d="M21 12a8 8 0 0 1-8 8H7l-4 2 1.3-5A9 9 0 1 1 21 12Z" />,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    back: <path d="M19 12H5m6-6-6 6 6 6" />,
    location: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function formatDistance(distance: number) {
  if (distance >= 1000) return `${(distance / 1000).toFixed(1).replace('.0', '')} km`;
  return `${Math.round(distance)} m`;
}

export function ListingDetail({ id }: { id: string }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [listing, setListing] = useState<PublicListing | null>(null);
  const [similar, setSimilar] = useState<PublicListing[]>([]);
  const [reviews, setReviews] = useState<ListingReview[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState<'not-found' | 'unavailable' | 'network'>('network');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [appointmentOpen, setAppointmentOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reviewReportOpen, setReviewReportOpen] = useState<string | null>(null);
  const [appointments, setAppointments] = useState<AppointmentSummary[]>([]);
  const [routePath, setRoutePath] = useState<[number, number][]>([]);
  const [directionsInfo, setDirectionsInfo] = useState('');
  const [directionsLoading, setDirectionsLoading] = useState(false);
  const [reviewEligibility, setReviewEligibility] = useState<{ canReview: boolean; appointmentId: string | null; review: ListingReview | null }>({ canReview: false, appointmentId: null, review: null });

  useEffect(() => {
    let active = true;
    setStatus('loading');
    async function loadListing() {
      try {
        let nextListing: PublicListing;
        try {
          nextListing = await getPublicListing(id);
        } catch (publicError) {
          if (user?.role === 'landlord') {
            try {
              nextListing = await getLandlordListing(id);
            } catch {
              throw publicError;
            }
          } else {
            throw publicError;
          }
        }
        const [nextSimilar, nextReviews] = await Promise.all([getSimilarListings(id), getListingReviews(id)]);
        if (!active) return;
        setListing(nextListing);
        setSimilar(nextSimilar);
        setReviews(nextReviews);
        setStatus('ready');
      } catch (nextError) {
        if (!active) return;
        const isAxiosError = axios.isAxiosError(nextError);
        const statusCode = isAxiosError ? nextError.response?.status : undefined;
        if (statusCode === 404) {
          setErrorKind('not-found');
          setError('Tin đăng không tồn tại hoặc đã không còn hiển thị.');
        } else if (!nextError) {
          setErrorKind('network');
          setError('Không thể kết nối máy chủ.');
        } else {
          setErrorKind('network');
          setError(nextError instanceof Error ? nextError.message : 'Không tải được tin đăng.');
        }
        setStatus('error');
      }
    }
    void loadListing();
    if (user?.role === 'renter') {
      void Promise.all([
        getSavedListingIds().then(() => setSaved(isListingSaved(id))).catch(() => undefined),
        getMyAppointments().then(setAppointments).catch(() => setAppointments([])),
        getListingReviewEligibility(id).then(setReviewEligibility).catch(() => setReviewEligibility({ canReview: false, appointmentId: null, review: null })),
      ]);
    }
    return () => { active = false; };
  }, [id, user?.role]);

  const images = useMemo(() => {
    const supplied = listing?.images?.map((image) => image.url).filter(Boolean) ?? [];
    if (listing?.thumbnail) supplied.unshift(listing.thumbnail);
    return supplied.length ? Array.from(new Set(supplied)) : [fallbackImage];
  }, [listing]);

  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
      if (event.key === 'ArrowLeft') setLightbox((value) => value === null ? null : (value - 1 + images.length) % images.length);
      if (event.key === 'ArrowRight') setLightbox((value) => value === null ? null : (value + 1) % images.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, images.length]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function toggleSaved() {
    if (!user) { router.push(`/login?returnTo=${encodeURIComponent(`/listings/${id}`)}`); return; }
    if (user.role !== 'renter' || saving) return;
    setSaving(true);
    try {
      if (saved) await unsaveListing(id); else await saveListing(id);
      setSaved(!saved);
      setToast(saved ? 'Đã bỏ lưu tin.' : 'Đã lưu tin.');
    } catch (nextError) {
      setToast(nextError instanceof Error ? nextError.message : 'Không thể cập nhật tin đã lưu.');
    } finally {
      setSaving(false);
    }
  }

  async function shareListing() {
    const url = window.location.href;
    try {
      let shared = false;
      if (navigator.share) {
        await navigator.share({ title: listing?.title, url });
        shared = true;
      } else {
        await navigator.clipboard.writeText(url);
      }
      setToast(shared ? 'Đã mở chia sẻ.' : 'Đã sao chép liên kết.');
    } catch {
      // Người dùng có thể hủy thao tác chia sẻ mà không cần báo lỗi.
    }
  }

  async function openDirections() {
    if (!listing) return;
    setDirectionsLoading(true);
    setDirectionsInfo('');
    if (!navigator.geolocation) {
      openGoogleDirections();
      setDirectionsLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        const result = await getListingDirections(id, position.coords.latitude, position.coords.longitude);
        if (result.geometry?.coordinates?.length) setRoutePath(result.geometry.coordinates.map(([lng, lat]) => [lat, lng]));
        if (result.distance) setDirectionsInfo(`${formatDistance(result.distance)} · ${result.duration ? `${Math.max(1, Math.round(result.duration / 60))} phút` : 'Đang cập nhật'}`);
      } catch {
        setDirectionsInfo('Không tải được tuyến. Đang mở Google Maps.');
        openGoogleDirections();
      } finally {
        setDirectionsLoading(false);
      }
    }, () => { openGoogleDirections(); setDirectionsLoading(false); }, { enableHighAccuracy: true, timeout: 8000 });
  }

  function openGoogleDirections() {
    if (!listing?.location?.coordinates) return;
    const [lng, lat] = listing.location.coordinates;
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank', 'noopener,noreferrer');
  }

  async function sendCallClick() {
    try { await recordCallClick(id); } catch { /* best effort */ }
  }

  async function openChat() {
    if (!user) { router.push(`/login?returnTo=${encodeURIComponent(`/listings/${id}`)}`); return; }
    if (user.role !== 'renter') return;
    try {
      const { openLandlordConversation } = await import('@/features/chat/api/chat.api');
      const conversation = await openLandlordConversation(id);
      router.push(`/me/chat/${conversation.id}${conversation.created ? '?focus=1' : ''}`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Không thể mở cuộc trò chuyện.');
    }
  }

  if (status === 'loading') return <><PublicNavigation /><main className="mx-auto max-w-[1320px] px-5 py-6" aria-busy="true" aria-label="Đang tải tin đăng"><div className="h-4 w-64 animate-pulse rounded bg-gray-100" /><div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"><div className="space-y-2"><div className="h-[280px] animate-pulse rounded-xl bg-gray-100 sm:h-[420px]" /><div className="h-40 animate-pulse rounded-xl bg-gray-100" /><div className="h-32 animate-pulse rounded-xl bg-gray-100" /></div><div className="h-72 animate-pulse rounded-xl bg-gray-100" /></div></main></>;
  if (status === 'error' || !listing) return <><PublicNavigation /><main className="mx-auto max-w-[1320px] px-5 py-16 text-center"><div className="mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-7"><span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-xl text-vinrent">{errorKind === 'network' ? '!' : '⌂'}</span><h1 className="mt-4 text-[24px] font-extrabold text-ink">{errorKind === 'network' ? 'Không thể tải tin đăng' : 'Tin này không còn hiển thị'}</h1><p role="alert" className="mt-2 text-[13px] leading-6 text-gray-600">{errorKind === 'network' ? error : 'ID không tồn tại, tin đã ẩn hoặc bị khóa.'}</p><div className="mt-5 flex justify-center gap-2"><Link href="/search" className="inline-flex h-11 items-center rounded-lg border border-gray-200 px-4 text-[13px] font-bold text-gray-700">Quay lại tìm kiếm</Link>{errorKind === 'network' && <button type="button" onClick={() => window.location.reload()} className="h-11 rounded-lg bg-vinrent px-4 text-[13px] font-bold text-white">Thử lại</button>}</div></div></main></>;

  const listingPosition: [number, number] = [listing.location.coordinates[1], listing.location.coordinates[0]];
  const pendingCount = appointments.filter((appointment) => appointment.status === 'pending').length;
  const canReview = reviews.length > 0;
  const existingReview = reviews.find((review) => typeof review.renterId !== 'string' && review.renterId?.name);
  const nearbyEntries = AMENITY_CODES
    .filter((code) => listing.nearby && listing.nearby[code] !== undefined);
  const amenityMarkers = nearbyEntries.map((code, index) => ({
    position: [listingPosition[0] + (index % 3 - 1) * 0.003, listingPosition[1] + (index < 3 ? 1 : -1) * 0.003] as [number, number],
    label: AMENITY_LABELS[code] ?? code,
  }));

  const isOwnListing = user?.role === 'landlord' && (listing.ownerId === user.id || listing.owner?.name === user.name);
  const restrictedRole = user?.role === 'landlord' && !isOwnListing || user?.role === 'cskh' || user?.role === 'admin';

  return <>
    <PublicNavigation />
    <main className="mx-auto max-w-[1320px] px-5 pb-28 pt-5 lg:pb-12">
      <div className="mb-4 flex items-center justify-between gap-3">
        <nav className="min-w-0 text-[12px] text-gray-500" aria-label="Đường dẫn"><button type="button" onClick={() => window.history.length > 1 ? router.back() : router.push('/search')} className="mr-2 inline-flex items-center gap-1 font-bold text-gray-700 hover:text-vinrent"><Icon name="back" size={15} /> Quay lại</button><Link href="/" className="hover:text-vinrent">Trang chủ</Link><span className="mx-1.5">›</span><span className="max-w-32 inline-block truncate align-bottom">{listing.address || 'Khu vực'}</span><span className="mx-1.5">›</span><span className="max-w-44 inline-block truncate align-bottom text-gray-700">{listing.title}</span></nav>
      </div>

      {listing.roomStatus === 'full' && !listing.activeTenancy && <div role="status" className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-[13px] font-semibold text-gray-700">Phòng hiện đã hết phòng. Bạn vẫn có thể xem thông tin, nhưng không thể đặt lịch.</div>}
      {listing.activeTenancy && listing.roomStatus === 'full' && <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-[13px] font-semibold text-green-800">Bạn đang thuê phòng này{listing.activeTenancy.respondedAt ? ` · Xác nhận từ ngày ${new Date(listing.activeTenancy.respondedAt).toLocaleDateString('vi-VN')}` : ''}</div>}
      {isOwnListing && listing.pendingRevision && <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] font-semibold text-amber-800">Bản sửa đang chờ admin duyệt</div>}
      {user?.role === 'admin' && listing.status && <div className="mb-4 inline-flex rounded-full bg-red-50 px-3 py-1.5 text-[11px] font-bold text-vinrent">Admin · {LISTING_STATUS_LABELS[(listing.status as keyof typeof LISTING_STATUS_LABELS) || 'draft']}</div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section>
            <div className="grid h-[280px] grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-xl bg-gray-100 sm:h-[420px]">
              <button type="button" aria-label="Mở ảnh lớn" onClick={() => setLightbox(0)} className="relative col-span-4 row-span-2 overflow-hidden sm:col-span-3">
                <Image src={images[0]} fill sizes="(max-width: 1024px) 100vw, 900px" priority unoptimized onError={(event) => { event.currentTarget.src = fallbackImage; }} alt={listing.title} className="object-cover" />
              </button>
              {images.slice(1, 5).map((image, index) => <button key={`${image}-${index}`} type="button" onClick={() => setLightbox(index + 1)} className="relative hidden overflow-hidden sm:block"><Image src={image} fill sizes="25vw" unoptimized onError={(event) => { event.currentTarget.src = fallbackImage; }} alt={`${listing.title} ${index + 2}`} className="object-cover" /></button>)}
            </div>
            <button type="button" onClick={() => setLightbox(0)} className="mt-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-[12px] font-bold text-gray-700 shadow-sm">Xem tất cả {images.length} ảnh</button>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${listing.roomStatus === 'full' ? 'bg-gray-100 text-gray-600' : 'bg-green-50 text-green-700'}`}>{listing.roomStatus === 'full' ? 'Hết phòng' : 'Còn phòng'}</span><h1 className="mt-3 text-[24px] font-extrabold leading-tight text-ink sm:text-[30px]">{listing.title}</h1><p className="mt-2 flex items-center gap-1.5 text-[13px] text-gray-600"><Icon name="location" size={15} /> {listing.address || 'TP. Hồ Chí Minh'}</p><p className="mt-2 text-[12px] text-gray-600"><span className="text-amber-500">★</span> {listing.avgRating ? `${listing.avgRating.toFixed(1)} (${listing.reviewCount ?? 0} đánh giá)` : 'Chưa có đánh giá'}</p></div>
              <div className="flex shrink-0 gap-2"><button type="button" onClick={() => void toggleSaved()} disabled={saving} className={`grid h-10 w-10 place-items-center rounded-lg border ${saved ? 'border-red-200 bg-red-50 text-vinrent' : 'border-gray-200 text-gray-600 hover:text-vinrent'}`} title={saved ? 'Bỏ lưu tin' : 'Lưu tin'}><Icon name="bookmark" /></button><button type="button" onClick={() => void shareListing()} className="grid h-10 w-10 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:text-vinrent" title="Chia sẻ"><Icon name="share" /></button></div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-gray-100 pt-5 sm:grid-cols-4"><div className="rounded-lg bg-red-50 p-3"><p className="text-[10px] font-bold uppercase text-gray-500">Giá/tháng</p><p className="mt-1 text-[18px] font-extrabold text-vinrent">{listing.price.toLocaleString('vi-VN')} đ</p></div><div className="rounded-lg bg-gray-50 p-3"><p className="text-[10px] font-bold uppercase text-gray-500">Diện tích</p><p className="mt-1 text-[18px] font-extrabold text-ink">{listing.area} m²</p></div><div className="rounded-lg bg-gray-50 p-3"><p className="text-[10px] font-bold uppercase text-gray-500">Khu vực</p><p className="mt-1 text-[13px] font-bold text-ink">{listing.address?.split(',').slice(-2, -1)[0]?.trim() || 'TP. Hồ Chí Minh'}</p></div><div className="rounded-lg bg-gray-50 p-3"><p className="text-[10px] font-bold uppercase text-gray-500">Ngày đăng</p><p className="mt-1 text-[13px] font-bold text-ink">{listing.createdAt ? new Date(listing.createdAt).toLocaleDateString('vi-VN') : 'Mới đăng'}</p></div></div>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-5"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Thông tin phòng</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Mô tả</h2><p className={`mt-3 whitespace-pre-line text-[13px] leading-6 text-gray-700 ${expanded ? '' : 'line-clamp-6'}`}>{listing.description || 'Chủ trọ chưa bổ sung mô tả cho phòng trọ này.'}</p>{listing.description && <button type="button" onClick={() => setExpanded(!expanded)} className="mt-2 text-[12px] font-bold text-vinrent">{expanded ? 'Thu gọn' : 'Xem thêm'}</button>}</section>

          <section className="rounded-xl border border-gray-200 bg-white p-5"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Tiện nghi</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Đặc điểm phòng</h2><div className="mt-4 flex flex-wrap gap-2">{listing.features?.length ? listing.features.map((feature) => <span key={feature} className="rounded-full border border-red-100 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-800">✓ {FEATURE_LABELS[feature] ?? feature}</span>) : <span className="text-[13px] text-gray-500">Chưa cập nhật đặc điểm</span>}</div></section>

          <section className="rounded-xl border border-gray-200 bg-white p-5"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Tiện ích quanh đây</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Khoảng cách gần nhất</h2><div className="mt-4 divide-y divide-gray-100">{AMENITY_CODES.map((code) => { const distance = listing.nearby?.[code]; return <div key={code} className="flex items-center justify-between py-3"><span className="flex items-center gap-2 text-[13px] text-gray-700"><span>{amenityIcons[code]}</span>{AMENITY_LABELS[code]}</span><span className="text-[12px] font-bold text-gray-600">{distance != null ? formatDistance(distance) : 'Chưa có dữ liệu'}</span></div>; })}</div></section>

          <section className="rounded-xl border border-gray-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Vị trí</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Chỉ đường đến phòng</h2></div><button type="button" disabled={directionsLoading} onClick={() => void openDirections()} className="inline-flex items-center gap-2 rounded-lg bg-vinrent px-4 py-2.5 text-[12px] font-bold text-white hover:bg-red-700"><Icon name="location" size={16} /> {directionsLoading ? 'Đang tìm...' : 'Chỉ đường'}</button></div>{directionsInfo && <p role="status" className="mt-3 text-[12px] font-semibold text-green-700">{directionsInfo}</p>}<div className="mt-4 h-[340px] overflow-hidden rounded-xl"><ClientLeafletMap listings={[{ id, title: listing.title, price: listing.price, area: listing.area, address: listing.address, thumbnail: listing.thumbnail, position: listingPosition }]} center={listingPosition} zoom={15} routePath={routePath} amenityMarkers={amenityMarkers} /></div></section>

          <section id="reviews" className="rounded-xl border border-gray-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Đánh giá</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Nhận xét từ người thuê</h2></div></div>
            <ReviewsSection
              listingId={id}
              listing={listing}
              reviews={reviews}
              canReview={reviewEligibility.canReview}
              appointmentId={reviewEligibility.appointmentId}
              existingReview={reviewEligibility.review}
              currentUser={user}
              onChanged={setReviews}
              onEligibilityChanged={setReviewEligibility}
              onReport={(reviewId) => setReviewReportOpen(reviewId)}
            />
          </section>

          {similar.length > 0 && <section><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Có thể bạn thích</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Tin tương tự</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{similar.slice(0, 4).map((item) => <ListingCard key={item._id} listing={item} />)}</div></section>}
        </div>

        <aside className="hidden lg:sticky lg:top-[84px] lg:block">{isOwnListing ? <OwnerManagementCard listing={listing} /> : restrictedRole ? <RestrictedInfoCard listing={listing} /> : <ContactCard listing={listing} pendingCount={pendingCount} activeTenancy={listing.activeTenancy} onAppointment={() => setAppointmentOpen(true)} onChat={() => void openChat()} onCall={sendCallClick} onReport={() => setReportOpen(true)} />}</aside>
      </div>
    </main>

    {!restrictedRole && !isOwnListing && <div className="fixed inset-x-0 bottom-0 z-[900] border-t border-gray-200 bg-white p-3 shadow-[0_-8px_24px_rgba(15,23,42,.10)] lg:hidden"><div className="mx-auto flex max-w-[1320px] items-center gap-2">{listing.activeTenancy ? <><div className="min-w-0 flex-1 rounded-lg border border-green-200 bg-green-50 px-3 py-2"><p className="text-[11px] font-bold leading-4 text-green-800">Bạn đang thuê phòng này</p>{listing.activeTenancy.respondedAt && <p className="text-[10px] text-green-700">Xác nhận từ ngày {new Date(listing.activeTenancy.respondedAt).toLocaleDateString('vi-VN')}</p>}<Link href="/me/roommate-posts" className="mt-1 block text-[10px] font-bold text-green-800 underline">Đăng bài tìm người ở ghép</Link></div><button type="button" onClick={() => void openChat()} className="h-11 shrink-0 rounded-lg border border-red-200 px-3 text-[12px] font-bold text-vinrent">Nhắn tin</button></> : <><div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase text-gray-500">Giá thuê</p><p className="truncate text-[17px] font-extrabold text-vinrent">{listing.price.toLocaleString('vi-VN')} đ / tháng</p></div><button type="button" onClick={() => void openChat()} className="h-11 rounded-lg border border-red-200 px-3 text-[12px] font-bold text-vinrent">Nhắn tin</button><button type="button" disabled={listing.roomStatus === 'full'} onClick={() => user ? setAppointmentOpen(true) : router.push(`/login?returnTo=${encodeURIComponent(`/listings/${id}`)}`)} className="h-11 rounded-lg bg-vinrent px-3 text-[12px] font-bold text-white disabled:bg-gray-300">Đặt lịch</button></>}</div></div>}

    {lightbox !== null && <Lightbox images={images} index={lightbox} title={listing.title} onIndex={setLightbox} onClose={() => setLightbox(null)} />}
    {appointmentOpen && <AppointmentModal listing={listing} pendingCount={pendingCount} onClose={() => setAppointmentOpen(false)} onSuccess={(message) => { setAppointmentOpen(false); setToast(message); router.refresh(); }} />}
    {reportOpen && <ReportModal title="Báo cáo tin này" targetType="listing" targetId={id} onClose={() => setReportOpen(false)} onSuccess={() => { setReportOpen(false); setToast('Đã gửi báo cáo.'); }} />}
    {reviewReportOpen && <ReportModal title="Báo cáo đánh giá" targetType="review" targetId={reviewReportOpen} onClose={() => setReviewReportOpen(null)} onSuccess={() => { setReviewReportOpen(null); setToast('Đã gửi báo cáo đánh giá.'); }} />}
    {toast && <div role="status" className="fixed right-4 top-[82px] z-[1100] max-w-sm rounded-lg border border-red-100 bg-white px-4 py-3 text-[13px] font-semibold text-gray-800 shadow-lg">{toast}</div>}
  </>;
}

function ContactCard({ listing, pendingCount, activeTenancy, onAppointment, onChat, onCall, onReport }: {
  listing: PublicListing;
  pendingCount: number;
  activeTenancy?: { _id: string; respondedAt?: string };
  onAppointment: () => void;
  onChat: () => void;
  onCall: () => void;
  onReport: () => void;
}) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const ownerName = listing.owner?.name || 'Chủ trọ Vinrent';

  return <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,.06)]">
    <p className="text-[10px] font-bold uppercase text-gray-500">Giá thuê</p>
    <p className="mt-1 text-[24px] font-extrabold text-vinrent">{listing.price.toLocaleString('vi-VN')} đ <span className="text-[12px] font-medium text-gray-500">/ tháng</span></p>
    <div className="mt-5 flex items-center gap-3 border-t border-gray-100 pt-5">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-red-50 text-[16px] font-extrabold text-vinrent">{ownerName.trim().charAt(0).toUpperCase()}</span>
      <div className="min-w-0"><p className="text-[10px] font-bold uppercase text-gray-400">Chủ trọ</p><p className="truncate text-[14px] font-bold text-ink">{ownerName}</p></div>
    </div>
    {activeTenancy ? <div className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3"><p className="text-[12px] font-bold text-green-800">Bạn đang thuê phòng này</p>{activeTenancy.respondedAt && <p className="mt-1 text-[11px] text-green-700">Xác nhận từ ngày {new Date(activeTenancy.respondedAt).toLocaleDateString('vi-VN')}</p>}<Link href="/me/roommate-posts" className="mt-2 inline-block text-[11px] font-bold text-green-800 underline-offset-2 hover:underline">Đăng bài tìm người ở ghép</Link></div> : <><button type="button" disabled={pendingCount >= 3 || listing.roomStatus === 'full'} onClick={onAppointment} className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-vinrent text-[13px] font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-gray-300"> <Icon name="calendar" size={17} /> Đặt lịch xem phòng</button>{pendingCount >= 3 && <p className="mt-2 text-[11px] leading-4 text-red-600">Bạn đã có 3 lịch đang chờ. Hãy hủy hoặc chờ chủ trọ xử lý.</p>}</>}
    <button type="button" onClick={onChat} className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-gray-200 text-[13px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent"><Icon name="chat" size={17} /> Nhắn tin</button>
    {user ? (listing.owner?.phone ? <a href={`tel:${listing.owner.phone}`} onClick={onCall} className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-gray-200 text-[13px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent"><Icon name="phone" size={17} /> Gọi {listing.owner.phone}</a> : <p className="mt-3 text-center text-[12px] text-gray-500">Chủ trọ chưa cập nhật số điện thoại</p>) : <button type="button" onClick={() => router.push(`/login?returnTo=${encodeURIComponent(`/listings/${listing._id}`)}`)} className="mt-3 w-full text-center text-[12px] font-semibold text-vinrent hover:underline">Đăng nhập để xem số điện thoại</button>}
    <button type="button" onClick={onReport} className="mt-5 w-full text-center text-[11px] font-semibold text-gray-500 underline-offset-2 hover:text-vinrent hover:underline">Báo cáo tin này</button>
  </div>;
}

function Lightbox({ images, index, title, onIndex, onClose }: { images: string[]; index: number; title: string; onIndex: (index: number) => void; onClose: () => void }) {
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const move = (offset: number) => onIndex((index + offset + images.length) % images.length);
  return <div role="dialog" aria-modal="true" aria-label="Xem ảnh tin đăng" className="fixed inset-0 z-[1200] grid place-items-center bg-black/90 p-4"><button type="button" onClick={onClose} className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-2xl text-white" aria-label="Đóng">×</button><button type="button" onClick={() => move(-1)} className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-xl text-ink shadow">‹</button><figure className="max-h-[85vh] max-w-[1100px]" onTouchStart={(event) => setTouchStart(event.touches[0].clientX)} onTouchEnd={(event) => { if (touchStart === null) return; const delta = event.changedTouches[0].clientX - touchStart; if (Math.abs(delta) > 40) move(delta > 0 ? -1 : 1); setTouchStart(null); }}><Image src={images[index]} width={1200} height={800} unoptimized onError={(event) => { event.currentTarget.src = fallbackImage; }} alt={title} className="max-h-[78vh] max-w-full object-contain" /><figcaption className="mt-3 text-center text-[12px] font-bold text-white">{index + 1}/{images.length}</figcaption></figure><button type="button" onClick={() => move(1)} className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-xl text-ink shadow">›</button></div>;
}

function ReviewsSection({ listingId, listing, reviews, canReview, appointmentId, existingReview, currentUser, onChanged, onEligibilityChanged, onReport }: {
  listingId: string;
  listing: PublicListing;
  reviews: ListingReview[];
  canReview: boolean;
  appointmentId: string | null;
  existingReview: ListingReview | null;
  currentUser: { id: string; name?: string } | null;
  onChanged: (reviews: ListingReview[]) => void;
  onEligibilityChanged: (value: { canReview: boolean; appointmentId: string | null; review: ListingReview | null }) => void;
  onReport: (reviewId: string) => void;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const distribution = [5,4,3,2,1].map((star) => ({ star, count: reviews.filter((review) => review.rating === star).length }));
  const myReview = existingReview;

  useEffect(() => {
    if (existingReview) {
      setRating(existingReview.rating);
      setComment(existingReview.comment ?? '');
    }
  }, [existingReview]);

  async function submitReview() {
    if (!currentUser) { router.push(`/login?returnTo=${encodeURIComponent(`/listings/${listingId}`)}`); return; }
    if (!appointmentId) return;
    setSubmitting(true); setMessage('');
    try {
      if (myReview) await updateReview(myReview._id, { rating, comment });
      else await createListingReview(listingId, { appointmentId, rating, comment });
      setMessage(myReview ? 'Đã cập nhật đánh giá.' : 'Đã gửi đánh giá.');
      const fresh = await getListingReviews(listingId);
      const eligibility = await getListingReviewEligibility(listingId);
      onChanged(fresh);
      onEligibilityChanged(eligibility);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không thể gửi đánh giá.'); }
    finally { setSubmitting(false); }
  }

  return <section className="rounded-xl border border-gray-200 bg-white p-5"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Trải nghiệm thực tế</p><h2 className="mt-1 text-[20px] font-extrabold text-ink">Đánh giá</h2><div className="mt-5 grid gap-5 sm:grid-cols-[150px_1fr]"><div className="rounded-lg bg-gray-50 p-4 text-center"><p className="text-[34px] font-extrabold text-ink">{listing.avgRating ? listing.avgRating.toFixed(1) : '—'}</p><p className="text-amber-500">{'★'.repeat(Math.round(listing.avgRating || 0))}</p><p className="mt-1 text-[11px] text-gray-500">{listing.reviewCount ? `${listing.reviewCount} đánh giá` : 'Chưa có đánh giá'}</p></div><div className="space-y-2">{distribution.map((item) => <div key={item.star} className="grid grid-cols-[28px_1fr_28px] items-center gap-2 text-[11px] text-gray-600"><span>{item.star}★</span><div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-amber-400" style={{ width: `${reviews.length ? (item.count / reviews.length) * 100 : 0}%` }} /></div><span className="text-right">{item.count}</span></div>)}</div></div>
    <div className="mt-5 space-y-3">{reviews.length ? reviews.map((review) => { const name = typeof review.renterId === 'object' ? review.renterId?.name || 'Người thuê' : 'Người thuê'; return <article key={review._id} className="rounded-lg border border-gray-100 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-[13px] font-bold text-ink">{name}</p><p className="mt-1 text-amber-500 text-[12px]">{'★'.repeat(review.rating)}<span className="text-gray-300">{'★'.repeat(5-review.rating)}</span></p></div><div className="text-right"><p className="text-[11px] text-gray-400">{review.createdAt ? new Date(review.createdAt).toLocaleDateString('vi-VN') : ''}</p><button type="button" onClick={() => onReport(review._id)} className="mt-1 text-[10px] text-gray-500 underline hover:text-vinrent">Báo cáo</button></div></div>{review.comment && <p className="mt-3 text-[13px] leading-6 text-gray-700">{review.comment}</p>} {review.ownerReply && <div className="mt-3 border-l-2 border-red-200 bg-red-50 px-3 py-2 text-[12px] text-gray-700"><strong className="block text-vinrent">Chủ trọ trả lời</strong>{review.ownerReply}</div>}</article>; }) : <p className="rounded-lg bg-gray-50 px-4 py-5 text-center text-[12px] text-gray-500">Chưa có đánh giá nào.</p>}</div>
    {!currentUser ? <div className="mt-5 rounded-lg bg-gray-50 px-4 py-3 text-[12px] text-gray-600">Bạn cần <Link href={`/login?returnTo=${encodeURIComponent(`/listings/${listingId}`)}`} className="font-bold text-vinrent">đăng nhập</Link> và có lịch Hoàn thành để đánh giá.</div> : !canReview ? <div className="mt-5 rounded-lg bg-gray-50 px-4 py-3 text-[12px] text-gray-600">Bạn cần xem phòng (lịch Hoàn thành) để đánh giá tin này.</div> : <div className="mt-5 rounded-lg border border-gray-200 p-4"><p className="text-[13px] font-bold text-ink">Viết đánh giá của bạn</p><div className="mt-3 flex gap-1" aria-label="Chọn số sao">{[1,2,3,4,5].map((star) => <button key={star} type="button" onClick={() => setRating(star)} className={`text-xl ${star <= rating ? 'text-amber-400' : 'text-gray-300'}`}>★</button>)}</div><textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Chia sẻ trải nghiệm của bạn" rows={3} className="mt-3 w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-red-400" /><button type="button" disabled={submitting} onClick={() => void submitReview()} className="mt-3 rounded-lg bg-vinrent px-4 py-2.5 text-[12px] font-bold text-white disabled:bg-gray-300">{submitting ? 'Đang gửi...' : myReview ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</button>{message && <p role="status" className="mt-2 text-[12px] font-semibold text-gray-700">{message}</p>}</div>}</section>;
}

function AppointmentModal({ listing, pendingCount, onClose, onSuccess }: {
  listing: PublicListing;
  pendingCount: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const today = new Date();
  const [date, setDate] = useState(today.toISOString().slice(0, 10));
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [availableSlots, setAvailableSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getListingSlots(listing._id, date).then(setAvailableSlots).catch(() => setAvailableSlots([]));
  }, [date, listing._id]);

  if (!user) {
    router.push(`/login?returnTo=${encodeURIComponent(`/listings/${listing._id}`)}`);
    return null;
  }
  if (user.role !== 'renter') {
    return <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1100] grid place-items-center bg-black/40 p-4"><div className="w-full max-w-md rounded-xl bg-white p-5"><h2 className="text-xl font-extrabold text-ink">Chỉ người thuê có thể đặt lịch</h2><p className="mt-2 text-[13px] text-gray-600">Tài khoản chủ trọ hoặc nhân viên không thể gửi lịch xem phòng.</p><button type="button" onClick={onClose} className="mt-5 h-10 w-full rounded-lg bg-gray-100 text-[13px] font-bold">Đóng</button></div></div>;
  }

  const slots: string[] = [];
  for (let hour = APPOINTMENT_SLOT_START_HOUR; hour <= APPOINTMENT_SLOT_END_HOUR; hour += 1) {
    for (let minute = 0; minute < 60; minute += APPOINTMENT_SLOT_MINUTES) {
      if (hour === APPOINTMENT_SLOT_END_HOUR && minute > 0) break;
      slots.push(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    }
  }

  function isDisabled(slot: string) {
    const slotDate = new Date(`${date}T${slot}:00`);
    if (slotDate.getTime() <= Date.now()) return true;
    const backendSlot = availableSlots.find((item) => {
      const value = new Date(item.time);
      return value.getHours() === slotDate.getHours() && value.getMinutes() === slotDate.getMinutes();
    });
    return backendSlot ? !backendSlot.available : false;
  }

  async function submit() {
    if (!time) { setError('Vui lòng chọn khung giờ.'); return; }
    if (pendingCount >= APPOINTMENT_PENDING_LIMIT) { setError('Bạn đã đủ 3 lịch đang chờ. Không thể gửi thêm lịch.'); return; }
    setSubmitting(true); setError('');
    const payload = { listingId: listing._id, time: new Date(`${date}T${time}:00`).toISOString(), note: note.trim() || undefined };
    try {
      await createAppointment(payload);
      onSuccess('Đã gửi lịch hẹn. Trạng thái: Chờ xác nhận.');
    } catch (nextError) {
      if (axios.isAxiosError(nextError)) {
        const code = nextError.response?.data?.error?.code;
        const message = nextError.response?.data?.error?.message;
        if (code === 'APPOINTMENT_LIMIT_EXCEEDED') setError('Bạn đã đủ 3 lịch đang chờ. Không thể gửi thêm lịch hẹn.');
        else if (code === 'APPOINTMENT_SLOT_TAKEN') setError('Khung giờ đã có lịch xác nhận. Vui lòng chọn khung khác.');
        else if (code === 'APPOINTMENT_PAST_TIME') setError('Khung giờ xem phòng đã qua. Vui lòng chọn thời gian khác.');
        else if (code === 'APPOINTMENT_INVALID_SLOT') setError('Giờ hẹn phải theo khung 30 phút.');
        else setError(message || 'Không thể tạo lịch hẹn.');
      } else {
        setError(nextError instanceof Error ? nextError.message : 'Không thể tạo lịch hẹn.');
      }
    } finally { setSubmitting(false); }
  }

  return <div role="dialog" aria-modal="true" aria-label="Đặt lịch xem phòng" className="fixed inset-0 z-[1100] grid place-items-center bg-black/40 p-4"><div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold uppercase text-vinrent">Lịch hẹn xem phòng</p><h2 className="mt-1 text-[21px] font-extrabold text-ink">Chọn thời gian phù hợp</h2></div><button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-xl text-gray-500 hover:bg-gray-100">×</button></div>{pendingCount >= 3 && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] font-semibold text-red-700">Bạn đã đủ 3 lịch đang chờ. Không thể gửi thêm lịch hẹn.</p>}<label className="mt-5 block text-[12px] font-bold text-gray-700" htmlFor="appointment-date">Ngày xem</label><input id="appointment-date" type="date" min={today.toISOString().slice(0,10)} value={date} onChange={(event) => { setDate(event.target.value); setTime(''); }} className="mt-2 h-11 w-full rounded-lg border border-gray-200 px-3 text-[13px] outline-none focus:border-red-400"/><p className="mt-4 text-[12px] font-bold text-gray-700">Khung giờ</p><div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-5">{slots.map((slot) => <button key={slot} type="button" disabled={isDisabled(slot) || pendingCount >= 3} onClick={() => setTime(slot)} className={`h-10 rounded-lg border text-[12px] font-bold ${time === slot ? 'border-vinrent bg-red-50 text-vinrent' : 'border-gray-200 text-gray-700 hover:border-red-300'} disabled:bg-gray-100 disabled:text-gray-400`}>{slot}</button>)}</div><label className="mt-4 block text-[12px] font-bold text-gray-700" htmlFor="appointment-note">Ghi chú <span className="font-normal text-gray-400">(tùy chọn)</span></label><textarea id="appointment-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} className="mt-2 w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-red-400" placeholder="Ví dụ: Tôi có thể đến sớm 10 phút..."/><p className="mt-3 text-[11px] leading-5 text-gray-500">Chủ trọ có 24 giờ phản hồi và không quá giờ hẹn. Lịch của bạn cần được chủ trọ xác nhận.</p>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p>}<div className="mt-5 flex gap-2"><button type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-gray-200 text-[13px] font-bold text-gray-700">Hủy</button><button type="button" disabled={submitting || pendingCount >= 3} onClick={() => void submit()} className="h-11 flex-1 rounded-lg bg-vinrent text-[13px] font-bold text-white disabled:bg-gray-300">{submitting ? 'Đang gửi...' : 'Gửi lịch hẹn'}</button></div></div></div>;
}

function ReportModal({ title, targetType, targetId, onClose, onSuccess }: {
  title: string;
  targetType: 'listing' | 'review';
  targetId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [reason, setReason] = useState<'' | 'fake' | 'wrong_price' | 'scam' | 'offensive' | 'spam'>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const options = [
    ['fake', 'Tin ảo'], ['wrong_price', 'Sai giá'], ['scam', 'Lừa đảo'], ['offensive', 'Nội dung xúc phạm'], ['spam', 'Spam'],
  ] as const;

  if (!user) {
    return <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1100] grid place-items-center bg-black/40 p-4"><div className="w-full max-w-md rounded-xl bg-white p-5"><h2 className="text-[20px] font-extrabold text-ink">Cần đăng nhập</h2><p className="mt-2 text-[13px] text-gray-600">Bạn cần đăng nhập để gửi báo cáo vi phạm.</p><div className="mt-5 flex gap-2"><button type="button" onClick={onClose} className="h-10 flex-1 rounded-lg border border-gray-200 text-[13px] font-bold">Đóng</button><button type="button" onClick={() => router.push(`/login?returnTo=${encodeURIComponent(window.location.pathname)}`)} className="h-10 flex-1 rounded-lg bg-vinrent text-[13px] font-bold text-white">Đăng nhập</button></div></div></div>;
  }

  async function submit() {
    if (!reason) { setError('Vui lòng chọn lý do báo cáo.'); return; }
    setSubmitting(true); setError('');
    try {
      await createReport({ targetType, targetId, reason, note: note.trim() || undefined });
      onSuccess();
    } catch (nextError) {
      if (axios.isAxiosError(nextError)) {
        const code = nextError.response?.data?.error?.code;
        const message = nextError.response?.data?.error?.message;
        if (code === 'ALREADY_REPORTED') setError('Bạn đã báo cáo nội dung này.');
        else if (code === 'SELF_REPORT_NOT_ALLOWED') setError('Bạn không thể tự báo cáo nội dung của chính mình.');
        else setError(message || 'Không thể gửi báo cáo.');
      } else setError(nextError instanceof Error ? nextError.message : 'Không thể gửi báo cáo.');
    } finally { setSubmitting(false); }
  }

  return <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[1100] grid place-items-center bg-black/40 p-4"><div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl"><div className="flex items-center justify-between"><h2 className="text-[20px] font-extrabold text-ink">{title}</h2><button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-xl text-gray-500">×</button></div><div className="mt-4 space-y-2">{options.map(([value, label]) => <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-[13px] ${reason === value ? 'border-red-300 bg-red-50 text-vinrent' : 'border-gray-200 text-gray-700'}`}><input type="radio" name="report-reason" value={value} checked={reason === value} onChange={() => setReason(value)} />{label}</label>)}</div><label className="mt-4 block text-[12px] font-bold text-gray-700" htmlFor="report-note">Ghi chú <span className="font-normal text-gray-400">(tùy chọn)</span></label><textarea id="report-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} className="mt-2 w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-[13px] outline-none focus:border-red-400"/>{error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p>}<button type="button" disabled={submitting} onClick={() => void submit()} className="mt-4 h-11 w-full rounded-lg bg-vinrent text-[13px] font-bold text-white disabled:bg-gray-300">{submitting ? 'Đang gửi...' : 'Gửi báo cáo'}</button></div></div>;
}

function OwnerManagementCard({ listing }: { listing: PublicListing }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const isVisible = listing.status === 'approved' || listing.status === 'hidden';

  async function changeRoomStatus(roomStatus: 'available' | 'full') {
    setBusy(true); setMessage('');
    try { await updateLandlordRoomStatus(listing._id, roomStatus); setMessage(roomStatus === 'available' ? 'Đã đánh dấu còn phòng.' : 'Đã đánh dấu hết phòng.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Không thể đổi trạng thái phòng.'); }
    finally { setBusy(false); }
  }

  async function changeVisibility() {
    setBusy(true); setMessage('');
    try {
      await setLandlordListingVisibility(listing._id, listing.status === 'hidden');
      setMessage(listing.status === 'hidden' ? 'Đã hiển thị lại tin.' : 'Đã ẩn tin.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không thể đổi trạng thái hiển thị.'); }
    finally { setBusy(false); }
  }

  return <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,.06)]"><p className="text-[10px] font-bold uppercase text-gray-500">Quản lý tin đăng</p><p className="mt-2 text-[13px] font-bold text-ink">{LISTING_STATUS_LABELS[(listing.status as keyof typeof LISTING_STATUS_LABELS) || 'draft']}</p>{listing.pendingRevision && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">Bản sửa đang chờ admin duyệt</div>}<button type="button" disabled={busy} onClick={() => router.push(`/landlord/listings/${listing._id}/edit`)} className="mt-4 h-11 w-full rounded-lg bg-vinrent text-[13px] font-bold text-white">Sửa tin</button><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" disabled={busy || listing.status === 'locked'} onClick={() => void changeRoomStatus('available')} className="h-10 rounded-lg border border-green-200 bg-green-50 text-[11px] font-bold text-green-700">Còn phòng</button><button type="button" disabled={busy || listing.status === 'locked'} onClick={() => void changeRoomStatus('full')} className="h-10 rounded-lg border border-gray-200 text-[11px] font-bold text-gray-700">Hết phòng</button></div>{isVisible && <button type="button" disabled={busy || listing.status === 'locked'} onClick={() => void changeVisibility()} className="mt-2 h-10 w-full rounded-lg border border-gray-200 text-[12px] font-bold text-gray-700">{listing.status === 'hidden' ? 'Hiện tin' : 'Ẩn tin'}</button>} {message && <p role="status" className="mt-3 text-[11px] font-semibold text-gray-600">{message}</p>}</div>;
}

function RestrictedInfoCard({ listing }: { listing: PublicListing }) {
  const user = useAuthStore((state) => state.user);
  return <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,.06)]"><p className="text-[10px] font-bold uppercase text-gray-500">Thông tin tin đăng</p>{user?.role === 'admin' && <span className="mt-3 inline-flex rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-vinrent">Admin · {LISTING_STATUS_LABELS[(listing.status as keyof typeof LISTING_STATUS_LABELS) || 'draft']}</span>}<p className="mt-3 text-[13px] text-gray-600">Vai trò của bạn chỉ được xem thông tin công khai của tin này.</p></div>;
}

const amenityIcons: Record<string, string> = {
  market: '🏪', supermarket: '🛒', school: '🎓', hospital: '✚', busStop: '🚏', busStation: '🚌',
};
