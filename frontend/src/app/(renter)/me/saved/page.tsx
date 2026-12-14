'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { ListingCard } from '@/features/listings/components/ListingCard';
import { getSavedListings } from '@/features/saved/api/saved.api';
import type { PublicListing } from '@/features/listings/types';

export default function SavedListingsPage() {
	const [listings, setListings] = useState<PublicListing[]>([]);
	const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
	const [error, setError] = useState('');

	useEffect(() => {
		getSavedListings().then((result) => {
			setListings(result);
			setStatus('ready');
		}).catch((reason) => {
			setError(reason instanceof Error ? reason.message : 'Không tải được tin đã lưu.');
			setStatus('error');
		});
	}, []);

	return <>
		<PublicNavigation />
		<main className="mx-auto max-w-[1320px] px-5 py-8">
			<div className="mb-6 flex items-end justify-between gap-4">
				<div><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">Tài khoản người thuê</p><h1 className="mt-1 text-[26px] font-extrabold text-ink">Tin đã lưu</h1></div>
				<Link href="/search" className="text-[12px] font-bold text-vinrent hover:underline">Tìm thêm phòng →</Link>
			</div>
			{status === 'loading' && <p className="py-10 text-center text-[13px] text-gray-500">Đang tải tin đã lưu...</p>}
			{status === 'error' && <p role="alert" className="rounded-xl bg-red-50 px-4 py-4 text-[13px] text-red-700">{error}</p>}
			{status === 'ready' && listings.length === 0 && <p className="rounded-xl border border-gray-200 px-4 py-8 text-center text-[13px] text-gray-500">Bạn chưa lưu phòng nào.</p>}
			{status === 'ready' && listings.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{listings.map((listing) => <ListingCard key={listing._id} listing={listing} />)}</div>}
		</main>
	</>;
}
