'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import LeafletMap from '@/components/map/ClientLeafletMap';
import { THU_DUC_CENTER } from '@/components/map/map.constants';
import type { LeafletListing } from '@/components/map/LeafletMap';
import { getAreas, type Area } from '@/features/areas/api/areas.api';
import { ListingCard } from '@/features/listings/components/ListingCard';
import { getMapListings, getPublicListing, getPublicListings } from '@/features/listings/api/listings.api';
import { searchWithAi } from '@/features/search/api/search.api';
import type { ListingQuery, PublicListing } from '@/features/listings/types';

const numberParam = (params: URLSearchParams, name: string) => params.get(name) || '';

export default function SearchPage() {
	const router = useRouter();
	const [mapView, setMapView] = useState(false);
	const [paramsReady, setParamsReady] = useState(false);
	const [areas, setAreas] = useState<Area[]>([]);
	const [query, setQuery] = useState('');
	const [areaId, setAreaId] = useState('');
	const [minPrice, setMinPrice] = useState('');
	const [maxPrice, setMaxPrice] = useState('');
	const [minArea, setMinArea] = useState('');
	const [maxArea, setMaxArea] = useState('');
	const [radiusChoice, setRadiusChoice] = useState('');
	const [center, setCenter] = useState<[number, number]>(THU_DUC_CENTER);
	const [viewportRadius, setViewportRadius] = useState(5000);
	const [listings, setListings] = useState<PublicListing[]>([]);
	const [pins, setPins] = useState<LeafletListing[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [details, setDetails] = useState<Record<string, PublicListing>>({});
	const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
	const [message, setMessage] = useState('');
	const [myPosition, setMyPosition] = useState<[number, number] | null>(null);
	const [locationError, setLocationError] = useState('');
	const [listSearchQuery, setListSearchQuery] = useState('');
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		getAreas({ level: 'ward', type: 'phuong', limit: 50 }).then(setAreas).catch(() => setAreas([]));
		const params = new URLSearchParams(window.location.search);
		setMapView(params.get('view') === 'map');
		setQuery(params.get('q') ?? '');
		setListSearchQuery(params.get('q') ?? '');
		setAreaId(params.get('areaId') ?? '');
		setMinPrice(numberParam(params, 'minPrice'));
		setMaxPrice(numberParam(params, 'maxPrice'));
		setMinArea(numberParam(params, 'minArea'));
		setMaxArea(numberParam(params, 'maxArea'));
		setParamsReady(true);
	}, []);

	const effectiveRadius = radiusChoice ? Number(radiusChoice) : viewportRadius;
	const queryFilters = useMemo<ListingQuery>(() => ({
		...(areaId ? { areaId } : {}),
		...(minPrice ? { minPrice: Number(minPrice) } : {}),
		...(maxPrice ? { maxPrice: Number(maxPrice) } : {}),
		...(minArea ? { minArea: Number(minArea) } : {}),
		...(maxArea ? { maxArea: Number(maxArea) } : {}),
	}), [areaId, minPrice, maxPrice, minArea, maxArea]);

	const loadResults = useCallback(async () => {
		if (!paramsReady) return;
		setStatus('loading');
		setMessage('');
		try {
			if (mapView) {
				const params: ListingQuery = {
					...queryFilters,
					lat: center[0],
					lng: center[1],
					radius: effectiveRadius,
					limit: 50,
					sort: 'distance',
				};
				const mapParams = { ...params, limit: 50 };
				const [result, mapResult] = await Promise.all([getPublicListings(params), getMapListings(mapParams)]);
				setListings(result.listings);
				setPins(mapResult.listings.map((pin) => ({
					id: pin._id,
					title: pin.title,
					price: pin.price,
					thumbnail: pin.thumbnail,
					position: [pin.location.coordinates[1], pin.location.coordinates[0]],
				})));
			} else if (listSearchQuery.trim()) {
				const result = await searchWithAi(listSearchQuery.trim());
				if (result.mode === 'clarify') {
					setListings([]);
					setMessage(result.question ?? 'Vui lòng chọn khu vực phù hợp để tiếp tục tìm kiếm.');
				} else if (result.mode === 'fallback') {
					const fallback = result.prefilledFilter ?? {};
					const normalizedFallback = {
						...fallback,
						...(['areaId', 'amenities', 'features'] as const).reduce<Record<string, unknown>>((normalized, key) => {
							if (Array.isArray(fallback[key])) normalized[key] = (fallback[key] as unknown[]).join(',');
							return normalized;
						}, {}),
					};
					const filter = { ...queryFilters, ...normalizedFallback, limit: 20 } as ListingQuery;
					const listingsResult = await getPublicListings(filter);
					setListings(listingsResult.listings);
					setMessage(result.message ?? 'Tìm kiếm AI tạm thời không khả dụng. Đang hiển thị kết quả theo bộ lọc.');
				} else {
					setListings(result.results?.map((item) => item.listing) ?? []);
				}
			} else {
				const result = await getPublicListings({ ...queryFilters, limit: 20, sort: '-createdAt' });
				setListings(result.listings);
			}
			setStatus('ready');
		} catch (error) {
			setStatus('error');
			setMessage(error instanceof Error ? error.message : 'Không tải được kết quả tìm kiếm.');
		}
	}, [center, effectiveRadius, listSearchQuery, mapView, paramsReady, queryFilters]);

	useEffect(() => {
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => { void loadResults(); }, mapView ? 350 : 0);
		return () => { if (timer.current) clearTimeout(timer.current); };
	}, [loadResults, mapView]);

	const updateViewport = useCallback((nextCenter: [number, number], radius: number) => {
		setCenter((current) => (
			Math.abs(current[0] - nextCenter[0]) <= 0.00001 && Math.abs(current[1] - nextCenter[1]) <= 0.00001
				? current
				: nextCenter
		));
		const nextRadius = Math.min(radius, 100_000);
		setViewportRadius((current) => current === nextRadius ? current : nextRadius);
	}, []);

	function applyFilters(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const params = new URLSearchParams();
		if (mapView) params.set('view', 'map');
		if (areaId) params.set('areaId', areaId);
		if (minPrice) params.set('minPrice', minPrice);
		if (maxPrice) params.set('maxPrice', maxPrice);
		if (minArea) params.set('minArea', minArea);
		if (maxArea) params.set('maxArea', maxArea);
		if (!mapView && query.trim()) params.set('q', query.trim());
		router.push(`/search${params.size ? `?${params.toString()}` : ''}`);
		setListSearchQuery(mapView ? '' : query.trim());
	}

	async function selectPin(id: string) {
		setSelectedId(id);
		document.getElementById(`listing-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		if (details[id]) return;
		try {
			const listing = await getPublicListing(id);
			setDetails((existing) => ({ ...existing, [id]: listing }));
			setPins((existing) => existing.map((pin) => pin.id === id ? {
				...pin,
				title: listing.title,
				area: listing.area,
				address: listing.address,
				thumbnail: listing.thumbnail,
			} : pin));
		} catch {
			// The marker remains usable with the summary returned by the map endpoint.
		}
	}

	function locateMe() {
		setLocationError('');
		if (!navigator.geolocation) {
			setLocationError('Thiết bị chưa hỗ trợ vị trí.');
			return;
		}
		navigator.geolocation.getCurrentPosition((position) => {
			const next = [position.coords.latitude, position.coords.longitude] as [number, number];
			setMyPosition(next);
			setCenter(next);
			setViewportRadius(5000);
		}, () => setLocationError('Chưa lấy được vị trí của bạn.'), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 });
	}

	if (!mapView) return <>
		<PublicNavigation />
		<main className="mx-auto max-w-[1320px] px-5 py-8">
			<div className="mb-6 flex items-end justify-between gap-4">
				<div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Khám phá phòng trọ</p><h1 className="mt-1 text-[26px] font-extrabold text-ink">Tìm phòng phù hợp</h1></div>
				<Link href="/search?view=map" className="rounded-lg border border-gray-200 px-3.5 py-2.5 text-[12px] font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">Xem bản đồ</Link>
			</div>
			<form onSubmit={applyFilters} className="mb-6 grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
				<label className="sr-only" htmlFor="search-query">Tìm bằng AI</label><input id="search-query" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mô tả phòng muốn tìm" className="h-11 rounded-lg border border-gray-200 px-3 text-[13px] outline-none focus:border-red-400 lg:col-span-2" />
				<label className="sr-only" htmlFor="search-area">Khu vực</label><select id="search-area" value={areaId} onChange={(event) => setAreaId(event.target.value)} className="h-11 rounded-lg border border-gray-200 bg-white px-3 text-[13px] text-gray-700 outline-none focus:border-red-400"><option value="">Tất cả khu vực</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select>
				<label className="sr-only" htmlFor="search-price">Giá tối đa</label><input id="search-price" type="number" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Giá tối đa" className="h-11 rounded-lg border border-gray-200 px-3 text-[13px] outline-none focus:border-red-400" />
				<label className="sr-only" htmlFor="search-area-size">Diện tích tối thiểu</label><input id="search-area-size" type="number" value={minArea} onChange={(event) => setMinArea(event.target.value)} placeholder="Diện tích tối thiểu" className="h-11 rounded-lg border border-gray-200 px-3 text-[13px] outline-none focus:border-red-400" />
				<button type="submit" className="h-11 rounded-lg bg-vinrent px-4 text-[13px] font-bold text-white hover:bg-red-700">Tìm phòng</button>
			</form>
			{message && <p role="status" className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-[13px] text-amber-800">{message}</p>}
			{status === 'loading' && <p className="py-10 text-center text-[13px] text-gray-500">Đang tải phòng trọ...</p>}
			{status === 'error' && <p role="alert" className="rounded-xl bg-red-50 px-4 py-4 text-[13px] text-red-700">{message || 'Không tải được kết quả. Vui lòng thử lại.'}</p>}
			{status === 'ready' && listings.length === 0 && <p className="rounded-xl border border-gray-200 px-4 py-8 text-center text-[13px] text-gray-500">Chưa tìm thấy phòng phù hợp. Hãy thử thay đổi tiêu chí tìm kiếm.</p>}
			{status === 'ready' && listings.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{listings.map((listing) => <ListingCard key={listing._id} listing={listing} />)}</div>}
		</main>
	</>;

	return <>
		<PublicNavigation />
		<main className="flex h-[calc(100dvh-68px)] min-h-[560px] flex-col overflow-hidden lg:flex-row">
			<aside className="z-[500] flex w-full shrink-0 flex-col border-r border-gray-200 bg-white lg:w-[360px]">
				<div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
					<button type="button" onClick={() => router.push('/')} className="inline-flex items-center gap-2 text-[12px] font-bold text-gray-700 hover:text-vinrent"><span aria-hidden="true">←</span> Quay lại</button>
					  <span className="text-[12px] font-semibold text-gray-500">{status === 'ready' ? `${listings.length} phòng` : status === 'error' ? 'Lỗi tải dữ liệu' : 'Đang tìm...'}</span>
				</div>
				<form onSubmit={applyFilters} className="grid grid-cols-2 gap-2 border-b border-gray-200 p-3">
					<label className="sr-only" htmlFor="map-area">Khu vực</label><select id="map-area" value={areaId} onChange={(event) => setAreaId(event.target.value)} className="col-span-2 h-9 min-w-0 rounded-lg border border-gray-200 bg-white px-2 text-[11px] text-gray-700">
						<option value="">Tất cả khu vực</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
					</select>
					<label className="sr-only" htmlFor="map-min-price">Giá từ</label><input id="map-min-price" type="number" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="Giá từ" className="h-9 min-w-0 rounded-lg border border-gray-200 px-2.5 text-[11px] outline-none focus:border-red-400" />
					<label className="sr-only" htmlFor="map-max-price">Giá đến</label><input id="map-max-price" type="number" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Giá đến" className="h-9 min-w-0 rounded-lg border border-gray-200 px-2.5 text-[11px] outline-none focus:border-red-400" />
					<label className="sr-only" htmlFor="map-min-area">Diện tích từ</label><input id="map-min-area" type="number" value={minArea} onChange={(event) => setMinArea(event.target.value)} placeholder="Diện tích từ" className="h-9 min-w-0 rounded-lg border border-gray-200 px-2.5 text-[11px] outline-none focus:border-red-400" />
					<label className="sr-only" htmlFor="map-max-area">Diện tích đến</label><input id="map-max-area" type="number" value={maxArea} onChange={(event) => setMaxArea(event.target.value)} placeholder="Diện tích đến" className="h-9 min-w-0 rounded-lg border border-gray-200 px-2.5 text-[11px] outline-none focus:border-red-400" />
					<label className="sr-only" htmlFor="map-radius">Bán kính tìm</label><select id="map-radius" value={radiusChoice} onChange={(event) => setRadiusChoice(event.target.value)} className="h-9 min-w-0 rounded-lg border border-gray-200 bg-white px-2 text-[11px] text-gray-700">
						<option value="">Trong vùng bản đồ</option><option value="1000">Bán kính 1 km</option><option value="3000">Bán kính 3 km</option><option value="5000">Bán kính 5 km</option><option value="10000">Bán kính 10 km</option>
					</select>
					<button type="submit" className="h-9 rounded-lg bg-vinrent px-3 text-[11px] font-bold text-white hover:bg-red-700">Lọc phòng</button>
				</form>
				<div className="min-h-0 flex-1 overflow-y-auto p-3">
					{message && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{message}</p>}
					{status === 'loading' && <div className="space-y-3" aria-label="Đang tải phòng trọ">{[1, 2, 3].map((item) => <div key={item} className="h-32 animate-pulse rounded-xl bg-gray-100" />)}</div>}
					{status === 'error' && <div role="alert" className="rounded-lg bg-red-50 p-3 text-[12px] text-red-700">{message || 'Không tải được phòng. Vui lòng thử lại.'}<button type="button" onClick={() => void loadResults()} className="mt-2 block font-bold underline">Thử lại</button></div>}
					{status === 'ready' && listings.length === 0 && <div className="rounded-xl border border-gray-200 p-4 text-center"><p className="text-[13px] font-bold text-gray-800">Chưa có phòng gần khu vực này</p><p className="mt-1 text-[11px] leading-5 text-gray-500">Thử nới bộ lọc hoặc xem khu vực có phòng.</p><button type="button" onClick={() => { setAreaId(''); setMinPrice(''); setMaxPrice(''); setMinArea(''); setMaxArea(''); setRadiusChoice(''); setCenter(THU_DUC_CENTER); setViewportRadius(8000); }} className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[11px] font-bold text-vinrent hover:bg-red-100">Xem khu vực có phòng</button></div>}
					  {status === 'ready' && listings.length > 0 && <div className="space-y-3">{listings.map((listing) => <div id={`listing-${listing._id}`} key={listing._id} onClick={() => { void selectPin(listing._id); }} className={`rounded-xl transition ${selectedId === listing._id ? 'ring-2 ring-vinrent ring-offset-1' : ''}`}><ListingCard listing={listing} compact /></div>)}</div>}
				</div>
			</aside>
			<section className="relative min-h-[400px] flex-1 bg-gray-100" aria-label="Bản đồ phòng trọ">
				<LeafletMap
					interactive
					center={center}
					zoom={14}
					listings={pins.map((pin) => details[pin.id] ? {
						...pin,
						title: details[pin.id].title,
						area: details[pin.id].area,
						address: details[pin.id].address,
						thumbnail: details[pin.id].thumbnail,
					} : pin)}
					currentPosition={myPosition}
					activeListingId={selectedId}
					onListingSelect={(id) => { void selectPin(id); }}
					onViewportChange={updateViewport}
				/>
				<div className="absolute right-3 top-3 z-[500] flex flex-col gap-2">
					<button type="button" onClick={locateMe} className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-[11px] font-bold text-gray-800 shadow-md hover:text-vinrent">◎ Về vị trí của tôi</button>
					{locationError && <p role="status" className="max-w-48 rounded-lg bg-white px-3 py-2 text-[10px] text-red-700 shadow">{locationError}</p>}
				</div>
			</section>
		</main>
	</>;
}
