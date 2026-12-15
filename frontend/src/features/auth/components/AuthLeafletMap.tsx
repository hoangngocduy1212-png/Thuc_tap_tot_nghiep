'use client';

import LeafletMap from '@/components/map/ClientLeafletMap';

export interface AuthRoom {
  id: string;
  price: string;
  area: string;
  ward: string;
  image: string;
  position: [number, number];
}

interface AuthLeafletMapProps {
  rooms: AuthRoom[];
  activeRoomId: string | null;
  selectionToken: number;
  onActiveRoomChange: (id: string) => void;
  onMapReady?: (map: import('leaflet').Map) => void;
}

export default function AuthLeafletMap({ rooms, activeRoomId, selectionToken, onActiveRoomChange, onMapReady }: AuthLeafletMapProps) {
  return <LeafletMap
    center={[10.842, 106.744]}
    zoom={14}
    interactive
    zoomControl={false}
    onMapReady={onMapReady}
    activeListingId={activeRoomId}
    selectionToken={selectionToken}
    onListingSelect={onActiveRoomChange}
    className="auth-map absolute inset-0"
    listings={rooms.map((room) => ({
      id: room.id,
      price: room.price,
      area: room.area,
      address: room.ward,
      thumbnail: room.image,
      position: room.position,
    }))}
  />;
}
