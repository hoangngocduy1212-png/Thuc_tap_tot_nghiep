'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { AuthRoom } from './AuthLeafletMap';
import type L from 'leaflet';

const AuthLeafletMap = dynamic(() => import('./AuthLeafletMap'), { ssr: false });

const rooms: AuthRoom[] = [
	{
		id: 'linh-xuan',
		image: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=500&q=80',
		price: '2,6 triệu',
		area: '28 m²',
		ward: 'Phường Linh Xuân',
		position: [10.8805, 106.7568],
	},
	{
		id: 'an-khanh',
		image: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=500&q=80',
		price: '3,2 triệu',
		area: '32 m²',
		ward: 'Phường An Khánh',
		position: [10.8038, 106.7335],
	},
	{
		id: 'hiep-binh',
		image: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=500&q=80',
		price: '1,9 triệu',
		area: '22 m²',
		ward: 'Phường Hiệp Bình',
		position: [10.8407, 106.7115],
	},
];

export function AuthPromo() {
	const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
	const [selectionToken, setSelectionToken] = useState(0);
	const mapRef = useRef<L.Map | null>(null);
	const zoomOutRef = useRef<HTMLButtonElement | null>(null);
	const zoomInRef = useRef<HTMLButtonElement | null>(null);

	useEffect(() => {
		let active = true;
		import('leaflet').then(({ default: leaflet }) => {
			if (!active) return;
			if (zoomOutRef.current) leaflet.DomEvent.disableClickPropagation(zoomOutRef.current);
			if (zoomInRef.current) leaflet.DomEvent.disableClickPropagation(zoomInRef.current);
		});
		return () => { active = false; };
	}, []);

	const selectRoom = (id: string) => {
		setActiveRoomId(id);
		setSelectionToken((token) => token + 1);
	};

	return (
		<aside className="relative hidden h-full overflow-hidden lg:block" aria-label="Giới thiệu Vinrent">
			<AuthLeafletMap rooms={rooms} activeRoomId={activeRoomId} selectionToken={selectionToken} onActiveRoomChange={selectRoom} onMapReady={(map) => { mapRef.current = map; }} />
			<div className="pointer-events-none absolute inset-0 z-[400] bg-gradient-to-b from-black/15 via-black/5 to-slate-950/75" />
			<div className="pointer-events-none absolute left-7 right-7 top-8 z-[500] rounded-xl border border-white/20 bg-slate-950/45 px-5 py-4 text-white shadow-lg backdrop-blur-sm">
				<h2 className="max-w-xl text-[28px] font-extrabold leading-tight xl:text-[32px]">
					Tìm trọ ưng ý, gần mọi tiện ích
				</h2>
				<p className="mt-2 text-[14px] text-white/90 xl:text-[15px]">
					Mô tả nhu cầu bằng một câu, AI gợi ý phòng phù hợp
				</p>
			</div>
			<div className="pointer-events-none absolute bottom-7 left-7 right-7 z-[500] flex flex-col items-end gap-3">
				<div className="pointer-events-auto flex items-center gap-1" aria-label="Điều khiển bản đồ">
					<button
						ref={zoomOutRef}
						type="button"
						aria-label="Thu nhỏ bản đồ"
						onMouseDown={(event) => event.stopPropagation()}
						onClick={(event) => { event.stopPropagation(); mapRef.current?.zoomOut(); }}
						className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[20px] font-bold leading-none text-gray-800 shadow-lg hover:text-vinrent focus:outline-none focus:ring-2 focus:ring-red-300"
					>
						−
					</button>
					<button
						ref={zoomInRef}
						type="button"
						aria-label="Phóng to bản đồ"
						onMouseDown={(event) => event.stopPropagation()}
						onClick={(event) => { event.stopPropagation(); mapRef.current?.zoomIn(); }}
						className="grid h-9 w-9 place-items-center rounded-lg bg-white text-[20px] font-bold leading-none text-gray-800 shadow-lg hover:text-vinrent focus:outline-none focus:ring-2 focus:ring-red-300"
					>
						+
					</button>
				</div>
				<div className="grid w-full grid-cols-3 gap-3">
					{rooms.map((room) => (
						<button
							type="button"
							key={room.id}
							onClick={() => selectRoom(room.id)}
							aria-label={`Xem phòng ${room.ward}, ${room.price} mỗi tháng`}
							className={`pointer-events-auto min-w-0 overflow-hidden rounded-xl border bg-white text-left shadow-xl transition focus:outline-none focus:ring-2 focus:ring-red-300 ${
								activeRoomId === room.id
									? 'border-red-500 ring-2 ring-red-400'
									: 'border-white/30 hover:border-red-300'
							}`}
						>
							<div className="relative h-[72px] w-full xl:h-[86px]">
								<Image
									src={room.image}
									alt={`Phòng trọ ${room.ward}`}
									fill
									sizes="(min-width:1280px) 17vw, 18vw"
									className="object-cover"
								/>
							</div>
							<div className="p-2.5">
								<div className="flex items-center justify-between gap-1 text-[12px]">
									<strong className="text-vinrent">{room.price}/tháng</strong>
									<span className="text-gray-600">{room.area}</span>
								</div>
								<p className="mt-1 truncate text-[11px] text-gray-700">{room.ward}</p>
							</div>
						</button>
					))}
				</div>
			</div>
		</aside>
	);
}
