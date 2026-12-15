'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents, Polyline, CircleMarker } from 'react-leaflet';
import { THU_DUC_CENTER } from './map.constants';

export { THU_DUC_CENTER } from './map.constants';

export interface LeafletListing {
	id: string;
	title?: string;
	price: number | string;
	area?: number | string;
	address?: string;
	thumbnail?: string | null;
	position: [number, number];
}

export interface LeafletAmenityMarker {
	position: [number, number];
	label: string;
}

export interface LeafletMapProps {
	listings: LeafletListing[];
	center?: [number, number];
	zoom?: number;
	interactive?: boolean;
	showAttribution?: boolean;
	currentPosition?: [number, number] | null;
	activeListingId?: string | null;
	selectionToken?: number;
	className?: string;
	routePath?: [number, number][];
	amenityMarkers?: LeafletAmenityMarker[];
	onListingSelect?: (id: string) => void;
	onViewportChange?: (center: [number, number], radius: number) => void;
	onMapReady?: (map: L.Map) => void;
	zoomControl?: boolean;
}

const pinIcon = L.divIcon({
	className: 'auth-map-pin',
	html: '<svg width="32" height="44" viewBox="0 0 32 44" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M16 1C7.82 1 2 7.05 2 15.15C2 25.1 16 42 16 42C16 42 30 25.1 30 15.15C30 7.05 24.18 1 16 1Z" fill="#E94335" stroke="#FFFFFF" stroke-width="2"/><circle cx="16" cy="15" r="5.5" fill="#7B2D26"/></svg>',
	iconSize: [32, 44],
	iconAnchor: [16, 42],
	popupAnchor: [0, -38],
	tooltipAnchor: [0, -38],
});

const locationIcon = L.divIcon({
	className: 'vinrent-location-icon',
	html: '<span></span>',
	iconSize: [22, 22],
	iconAnchor: [11, 11],
});

const fallbackListingImage = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=800&q=80';

const clusterIcon = (count: number) => L.divIcon({
	className: 'vinrent-cluster-icon',
	html: `<span>${count}</span>`,
	iconSize: [38, 38],
	iconAnchor: [19, 19],
});

function MapCenter({ center, zoom }: { center: [number, number]; zoom?: number }) {
	const map = useMap();
	useEffect(() => {
		const current = map.getCenter();
		if (Math.abs(current.lat - center[0]) > 0.00001 || Math.abs(current.lng - center[1]) > 0.00001) {
			map.setView(center, map.getZoom(), { animate: false });
		}
	}, [center, map, zoom]);
	return null;
}

function ViewportEvents({ onChange }: { onChange?: LeafletMapProps['onViewportChange'] }) {
	const map = useMapEvents({
		moveend: () => {
			const center = map.getCenter();
			const radius = Math.max(500, Math.round(center.distanceTo(map.getBounds().getNorthEast())));
			onChange?.([center.lat, center.lng], radius);
		},
	});
	useEffect(() => {
		const center = map.getCenter();
		const radius = Math.max(500, Math.round(center.distanceTo(map.getBounds().getNorthEast())));
		onChange?.([center.lat, center.lng], radius);
	}, [map, onChange]);
	return null;
}

function ListingMarkers({ listings, onSelect, activeId, selectionToken }: {
	listings: LeafletListing[];
	onSelect?: (id: string) => void;
	activeId?: string | null;
	selectionToken?: number;
}) {
	const map = useMap();
	const zoom = map.getZoom();
	const markerRefs = useRef<Record<string, L.Marker | null>>({});
	const [, setRevision] = useState(0);
	useMapEvents({ zoomend: () => setRevision((value) => value + 1), moveend: () => setRevision((value) => value + 1) });

	const groups = useMemo(() => {
		const grouped = new Map<string, LeafletListing[]>();
		for (const listing of listings) {
			const point = map.project(listing.position, zoom);
			const key = `${Math.floor(point.x / 54)}:${Math.floor(point.y / 54)}`;
			grouped.set(key, [...(grouped.get(key) ?? []), listing]);
		}
		return [...grouped.values()];
	}, [listings, map, zoom]);

	useEffect(() => {
		if (!activeId) return;
		const listing = listings.find((item) => item.id === activeId);
		const marker = markerRefs.current[activeId];
		if (!listing || !marker) return;
		map.flyTo(listing.position, Math.max(15, map.getZoom()), { duration: 0.6 });
		window.setTimeout(() => marker.openPopup(), 650);
	}, [activeId, listings, map, selectionToken]);

	return <>
		{groups.map((group) => {
			if (group.length > 1) {
				const bounds = L.latLngBounds(group.map((item) => item.position));
				return <Marker
					key={`cluster-${group.map((item) => item.id).sort().join('-')}`}
					position={bounds.getCenter()}
					icon={clusterIcon(group.length)}
					eventHandlers={{ click: () => map.fitBounds(bounds, { padding: [40, 40], maxZoom: 17 }) }}
				/>;
			}
			const listing = group[0];
			const price = typeof listing.price === 'number' ? `${listing.price.toLocaleString('vi-VN')} đ` : listing.price;
			const area = typeof listing.area === 'number' ? `${listing.area} m²` : listing.area;
			return <Marker
				key={listing.id}
				position={listing.position}
				icon={pinIcon}
				ref={(marker) => { markerRefs.current[listing.id] = marker; }}
				eventHandlers={{ click: () => onSelect?.(listing.id) }}
			>
				<Tooltip direction="top" offset={[0, -38]} opacity={1}>{price}/tháng</Tooltip>
				<Popup offset={[0, -4]}>
					<div className="w-[220px] text-gray-800">
						{listing.thumbnail && <img src={listing.thumbnail} onError={(event) => { if (event.currentTarget.src !== fallbackListingImage) event.currentTarget.src = fallbackListingImage; }} alt="" className="mb-2 h-24 w-full rounded-md object-cover" />}
						<strong className="block text-[14px] text-vinrent">{price}/tháng</strong>
						{area && <span className="mt-1 block text-[12px]">Diện tích: {area}</span>}
						{listing.address && <span className="mt-1 block text-[12px]">{listing.address}</span>}
						<Link href={`/listings/${listing.id}`} className="mt-2 inline-flex text-[12px] font-bold text-vinrent hover:underline">Xem chi tiết</Link>
					</div>
				</Popup>
			</Marker>;
		})}
	</>;
}

function MapSizeObserver({ onMapReady }: { onMapReady?: (map: L.Map) => void }) {
	const map = useMap();

	useEffect(() => {
		map.attributionControl.setPrefix(false);
		const container = map.getContainer();
		const invalidate = () => map.invalidateSize({ pan: false });
		const observer = new ResizeObserver(() => {
			requestAnimationFrame(invalidate);
		});

		onMapReady?.(map);
		observer.observe(container);
		invalidate();

		return () => observer.disconnect();
	}, [map, onMapReady]);

	return null;
}

export default function LeafletMap({
	listings,
	center = THU_DUC_CENTER,
	zoom = 14,
	interactive = true,
	showAttribution = true,
	currentPosition,
	activeListingId,
	selectionToken,
	className = '',
	routePath = [],
	amenityMarkers = [],
	onListingSelect,
	onViewportChange,
	onMapReady,
	zoomControl = true,
}: LeafletMapProps) {
	return <MapContainer
		center={center}
		zoom={zoom}
		minZoom={11}
		maxZoom={19}
		zoomControl={interactive && zoomControl}
		dragging={interactive}
		scrollWheelZoom={interactive}
		doubleClickZoom={interactive}
		touchZoom={interactive}
		boxZoom={interactive}
		keyboard={interactive}
		attributionControl={showAttribution}
		className={`vinrent-map h-full w-full ${interactive ? '' : 'pointer-events-none'} ${className}`}
	>
		<MapCenter center={center} zoom={zoom} />
		<MapSizeObserver onMapReady={onMapReady} />
		<TileLayer attribution={'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>'} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
		<ListingMarkers listings={listings} onSelect={onListingSelect} activeId={activeListingId} selectionToken={selectionToken} />
		{routePath.length > 1 && <Polyline positions={routePath} pathOptions={{ color: '#dc2626', weight: 5, opacity: 0.85 }} />}
		{amenityMarkers.map((amenity, index) => <CircleMarker
			key={`${amenity.label}-${index}`}
			center={amenity.position}
			radius={7}
			pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }}
		><Tooltip direction="top">{amenity.label}</Tooltip></CircleMarker>)}
		{currentPosition && <Marker position={currentPosition} icon={locationIcon} />}
	</MapContainer>;
}
