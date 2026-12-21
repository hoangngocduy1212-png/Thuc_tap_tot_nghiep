'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import LeafletMap from '@/components/map/ClientLeafletMap';
import { THU_DUC_CENTER } from '@/components/map/map.constants';
import { Area, getAreas } from '@/features/areas/api/areas.api';
import { ListingCard } from '@/features/listings/components/ListingCard';
import { getPublicListings } from '@/features/listings/api/listings.api';
import type { PublicListing } from '@/features/listings/types';

type SearchMode = 'ai' | 'filters';
type LocationState = 'checking' | 'prompt' | 'located' | 'failed';

const bannerImage = 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=2200&q=88';

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<SearchMode>('ai');
  const [query, setQuery] = useState('');
  const [areaId, setAreaId] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minArea, setMinArea] = useState('');
  const [areas, setAreas] = useState<Area[]>([]);
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [nearbyListings, setNearbyListings] = useState<PublicListing[]>([]);
  const [areasState, setAreasState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listingsState, setListingsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [locationState, setLocationState] = useState<LocationState>('checking');
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);

  useEffect(() => {
    getAreas({ level: 'ward', type: 'phuong', limit: 50 }).then((result) => {
      setAreas(result);
      setAreasState('ready');
    }).catch(() => setAreasState('error'));
    getPublicListings({ limit: 8, sort: '-createdAt' }).then((result) => {
      setListings(result.listings);
      setListingsState('ready');
    }).catch(() => setListingsState('error'));
  }, []);

  useEffect(() => {
    let active = true;
    const [lat, lng] = currentPosition ?? THU_DUC_CENTER;
    getPublicListings({ lat, lng, radius: 3000, sort: 'distance', limit: 8 }).then((result) => {
      if (active) setNearbyListings(result.listings);
    }).catch(() => {
      if (active) setNearbyListings([]);
    });
    return () => { active = false; };
  }, [currentPosition]);

  useEffect(() => {
    let active = true;
    if (!navigator.geolocation) {
      setLocationState('failed');
      return;
    }
    if (!navigator.permissions) {
      setLocationState('prompt');
      return;
    }
    navigator.permissions.query({ name: 'geolocation' }).then((permission) => {
      if (!active) return;
      if (permission.state === 'granted') requestLocation();
      else if (permission.state === 'denied') setLocationState('failed');
      else setLocationState('prompt');
    }).catch(() => {
      if (active) setLocationState('prompt');
    });
    return () => { active = false; };
  }, []);

  function requestLocation() {
    setLocationState('checking');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCurrentPosition([position.coords.latitude, position.coords.longitude]);
        setLocationState('located');
      },
      () => {
        setCurrentPosition(null);
        setLocationState('failed');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (mode === 'ai') {
      if (query.trim()) params.set('q', query.trim());
    } else {
      if (areaId) params.set('areaId', areaId);
      if (maxPrice) params.set('maxPrice', maxPrice);
      if (minArea) params.set('minArea', minArea);
    }
    router.push(`/search${params.size ? `?${params.toString()}` : ''}`);
  }

  return <>
    <PublicNavigation />
    <main className="mx-auto max-w-[1320px] px-5 pb-16">
      <section className="relative mt-6 overflow-hidden rounded-2xl bg-gray-900 px-5 py-7 text-white sm:px-7 lg:px-10 lg:py-9">
        <img src={bannerImage} alt="Không gian phòng trọ sáng, gọn gàng" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gray-950/65" />
        <div className="relative grid items-stretch gap-6 lg:grid-cols-[minmax(0,3fr)_clamp(440px,35vw,480px)] lg:gap-10">
          <div className="flex min-w-0 flex-col">
            <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.12em] text-red-200">Vinrent · Tìm phòng dễ hơn</p>
            <h1 className="max-w-[650px] whitespace-normal text-[34px] font-extrabold leading-[1.2] md:text-[42px] lg:whitespace-nowrap lg:text-[36px] xl:text-[42px]">Tìm trọ ưng ý, gần mọi tiện ích</h1>
            <p className="mt-3 text-[14px] text-white/85">Tin đăng được duyệt trước khi hiển thị.</p>
            <div className="mt-6 rounded-xl bg-white p-2 text-ink shadow-xl lg:mt-auto">
              <div role="tablist" aria-label="Cách tìm phòng" className="flex gap-1 border-b border-gray-100 px-1 pb-2">
                <button role="tab" aria-selected={mode === 'ai'} type="button" onClick={() => setMode('ai')} className={`rounded-lg px-4 py-2 text-[13px] font-bold ${mode === 'ai' ? 'bg-red-50 text-vinrent' : 'text-gray-500 hover:bg-gray-50'}`}>Tìm bằng AI</button>
                <button role="tab" aria-selected={mode === 'filters'} type="button" onClick={() => setMode('filters')} className={`rounded-lg px-4 py-2 text-[13px] font-bold ${mode === 'filters' ? 'bg-red-50 text-vinrent' : 'text-gray-500 hover:bg-gray-50'}`}>Bộ lọc</button>
              </div>
              <form onSubmit={submitSearch} className="p-2">
                {mode === 'ai' ? <>
                  <label htmlFor="home-search" className="sr-only">Mô tả phòng trọ bạn muốn tìm</label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input id="home-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ví dụ: Thủ Đức dưới 3 triệu, gần chợ, có gác" className="h-12 min-w-0 flex-1 rounded-lg border border-gray-200 px-3 text-[13px] outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
                    <button className="h-12 rounded-lg bg-vinrent px-6 text-[13px] font-bold text-white hover:bg-red-700" type="submit">Tìm phòng</button>
                  </div>
                  <button type="button" onClick={() => setQuery('Thủ Đức dưới 3 triệu, gần chợ, có gác')} className="mt-2 text-left text-[11px] text-gray-500 hover:text-vinrent">Gợi ý: Thủ Đức dưới 3 triệu, gần chợ, có gác</button>
                </> : <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="sr-only" htmlFor="home-area">Khu vực</label>
                  <select id="home-area" value={areaId} onChange={(event) => setAreaId(event.target.value)} className="h-11 min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[12px] text-gray-700 outline-none focus:border-red-400">
                    <option value="">Khu vực</option>
                    {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
                  </select>
                  <label className="sr-only" htmlFor="home-max-price">Giá tối đa</label>
                  <select id="home-max-price" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} className="h-11 min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[12px] text-gray-700 outline-none focus:border-red-400">
                    <option value="">Khoảng giá</option><option value="2000000">Dưới 2 triệu</option><option value="3000000">Dưới 3 triệu</option><option value="5000000">Dưới 5 triệu</option><option value="8000000">Dưới 8 triệu</option>
                  </select>
                  <label className="sr-only" htmlFor="home-min-area">Diện tích tối thiểu</label>
                  <select id="home-min-area" value={minArea} onChange={(event) => setMinArea(event.target.value)} className="h-11 min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[12px] text-gray-700 outline-none focus:border-red-400">
                    <option value="">Diện tích</option><option value="15">Từ 15 m²</option><option value="20">Từ 20 m²</option><option value="30">Từ 30 m²</option>
                  </select>
                  <button className="h-11 rounded-lg bg-vinrent px-4 text-[13px] font-bold text-white hover:bg-red-700" type="submit">Tìm phòng</button>
                </div>}
              </form>
            </div>
          </div>

          <div className="min-w-0 lg:flex lg:flex-col">
            <div className="mb-2 flex h-5 items-center justify-between gap-3">
              <span className="text-[12px] font-semibold text-white">Phòng trọ quanh bạn</span>
            </div>
            <div className="relative h-[240px] w-full overflow-hidden rounded-xl border-[3px] border-white shadow-2xl sm:h-[260px] lg:h-[320px]">
              <LeafletMap
                interactive={false}
                showAttribution={true}
                className="home-minimap-map"
                center={currentPosition ?? THU_DUC_CENTER}
                zoom={14}
                currentPosition={currentPosition}
                listings={nearbyListings.map((listing) => ({
                  id: listing._id,
                  title: listing.title,
                  price: listing.price,
                  area: listing.area,
                  address: listing.address,
                  thumbnail: listing.thumbnail,
                  position: [listing.location.coordinates[1], listing.location.coordinates[0]],
                }))}
              />
              <Link href="/search?view=map" aria-label="Mở bản đồ tìm phòng" className="absolute inset-0 z-[450] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300" />
              {locationState === 'prompt' && <button type="button" onClick={(event) => { event.stopPropagation(); requestLocation(); }} className="absolute bottom-10 left-3 z-[500] rounded-lg bg-white px-3 py-2 text-[11px] font-bold text-ink shadow-lg hover:text-vinrent">Bật vị trí của tôi</button>}
              {locationState === 'failed' && <div className="absolute bottom-10 left-3 z-[500] flex items-center gap-2 rounded-lg bg-white/95 px-2 py-1.5 text-[11px] text-gray-700 shadow-lg">
                <span>Chưa lấy được vị trí</span>
                <button type="button" onClick={(event) => { event.stopPropagation(); requestLocation(); }} className="rounded-md bg-vinrent px-2 py-1 font-bold text-white hover:bg-red-700">Thử lại</button>
              </div>}
              <Link href="/search?view=map" className="absolute bottom-3 right-3 z-[500] rounded-lg bg-white/95 px-3 py-2 text-[11px] font-bold text-vinrent">Mở bản đồ <span aria-hidden="true">↗</span></Link>
            </div>
            {locationState === 'checking' && <p className="mt-1 text-[10px] text-white/70">Đang xác định vị trí...</p>}
          </div>
        </div>
      </section>

      <section className="mt-11" aria-labelledby="areas-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Khám phá thành phố</p><h2 id="areas-heading" className="mt-1 text-[21px] font-extrabold text-ink">Tìm theo khu vực</h2></div>
          <Link href="/search" className="whitespace-nowrap text-[12px] font-bold text-vinrent hover:underline">Tất cả khu vực <span aria-hidden="true">→</span></Link>
        </div>
        {areasState === 'loading' && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-[74px] animate-pulse rounded-xl bg-gray-100" />)}</div>}
        {areasState === 'error' && <p role="status" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-[13px] text-red-700">Chưa tải được danh mục khu vực. Vui lòng thử lại sau.</p>}
        {areasState === 'ready' && areas.length === 0 && <p className="rounded-xl border border-gray-200 px-4 py-5 text-[13px] text-gray-500">Chưa có khu vực để hiển thị.</p>}
        {areasState === 'ready' && areas.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {areas.slice(0, 10).map((area, index) => <Link key={area.id} href={`/search?areaId=${encodeURIComponent(area.id)}`} className="group flex min-h-[76px] items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 transition hover:border-red-200 hover:bg-red-50/40">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${index % 2 ? 'bg-gray-100 text-gray-700' : 'bg-red-50 text-vinrent'}`} aria-hidden="true"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 10.5 12 3l9 7.5M5 9v11h14V9M9 20v-6h6v6" /></svg></span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-bold text-gray-800 group-hover:text-vinrent">{area.name}</span><span className="mt-0.5 block text-[11px] text-gray-500">Xem phòng trọ</span></span>
          </Link>)}
        </div>}
      </section>

      <section className="mt-12" aria-labelledby="new-listings-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Cập nhật mỗi ngày</p><h2 id="new-listings-heading" className="mt-1 text-[21px] font-extrabold text-ink">Phòng mới đăng</h2></div>
          <Link href="/search?sort=-createdAt" className="whitespace-nowrap text-[12px] font-bold text-vinrent hover:underline">Xem tất cả <span aria-hidden="true">→</span></Link>
        </div>
        {listingsState === 'loading' && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-[280px] animate-pulse rounded-xl bg-gray-100" />)}</div>}
        {listingsState === 'error' && <p role="status" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-[13px] text-red-700">Chưa tải được phòng mới đăng. Vui lòng thử lại sau.</p>}
        {listingsState === 'ready' && listings.length === 0 && <p className="rounded-xl border border-gray-200 px-4 py-5 text-[13px] text-gray-500">Hiện chưa có phòng trọ phù hợp để hiển thị.</p>}
        {listingsState === 'ready' && listings.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{listings.slice(0, 8).map((listing) => <ListingCard key={listing._id} listing={listing} />)}</div>}
      </section>
    </main>
  </>;
}