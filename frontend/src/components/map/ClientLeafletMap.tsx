'use client';

import dynamic from 'next/dynamic';
import type { LeafletMapProps } from './LeafletMap';

const LeafletMap = dynamic(() => import('./LeafletMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-gray-100" aria-label="Đang tải bản đồ" />,
});

export default function ClientLeafletMap(props: LeafletMapProps) {
  return <LeafletMap {...props} />;
}