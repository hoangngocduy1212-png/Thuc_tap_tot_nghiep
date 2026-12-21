'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { PublicListing } from '@/features/listings/types';
import { getSavedListingIds, isListingSaved, saveListing, unsaveListing } from '@/features/saved/api/saved.api';
import { useAuthStore } from '@/store/authStore';

const fallbackImage = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=800&q=80';

export function ListingCard({ listing, compact = false }: { listing: PublicListing; compact?: boolean }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (user?.role !== 'renter') return;
    getSavedListingIds().then(() => setSaved(isListingSaved(listing._id))).catch(() => undefined);
  }, [listing._id, user?.role]);

  async function toggleSaved() {
    if (user?.role !== 'renter') {
      router.push('/login');
      return;
    }
    if (saving) return;
    setSaving(true);
    setSaveError('');
    try {
      if (saved) await unsaveListing(listing._id);
      else await saveListing(listing._id);
      setSaved(!saved);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không thể cập nhật tin đã lưu.');
    } finally {
      setSaving(false);
    }
  }

  return <article className={`group overflow-hidden rounded-xl border border-gray-200 bg-white ${compact ? 'flex gap-3 p-3' : ''}`}>
    <Link href={`/listings/${listing._id}`} className={compact ? 'relative h-24 w-28 shrink-0 overflow-hidden rounded-lg' : 'relative block aspect-[1.55] overflow-hidden'}>
      <Image src={listing.thumbnail || fallbackImage} fill sizes={compact ? '112px' : '(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw'} alt={listing.title} className="object-cover transition duration-300 group-hover:scale-[1.03]" />
    </Link>
    <div className={compact ? 'min-w-0 flex-1 py-0.5' : 'p-4'}>
    {saveError && <p role="status" className="mb-1 text-[10px] text-red-600">{saveError}</p>}
      <div className="flex items-start justify-between gap-2">
        <Link href={`/listings/${listing._id}`} className="line-clamp-2 text-[14px] font-bold leading-5 text-ink hover:text-vinrent">{listing.title}</Link>
        <button
          type="button"
          disabled={saving}
          onClick={(event) => { event.stopPropagation(); void toggleSaved(); }}
          title={saved ? 'Bỏ lưu tin' : 'Lưu tin'}
          aria-label={saved ? 'Bỏ lưu tin' : 'Lưu tin'}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition ${saved ? 'border-red-200 bg-red-50 text-vinrent' : 'border-gray-200 text-gray-500 hover:border-red-200 hover:text-vinrent'}`}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.8L6 21z" /></svg>
        </button>
      </div>
      <p className="mt-2 text-[15px] font-extrabold text-vinrent">{listing.price.toLocaleString('vi-VN')} đ <span className="text-[12px] font-medium text-gray-500">/ tháng</span></p>
      <div className="mt-2 flex items-center gap-2 text-[12px] text-gray-600">
        <span className="font-semibold">{listing.area} m²</span>
        <span aria-hidden="true" className="h-1 w-1 rounded-full bg-gray-300" />
        <span className="line-clamp-1">{listing.address || 'TP. Hồ Chí Minh'}</span>
      </div>
    </div>
  </article>;
}