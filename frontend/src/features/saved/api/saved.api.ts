import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { PublicListing } from '@/features/listings/types';

const savedIdsCache = new Map<string, Set<string>>();
const savedIdsRequests = new Map<string, Promise<Set<string>>>();

function currentSessionKey(): string {
  return typeof window === 'undefined' ? '' : localStorage.getItem('vinrent_token') ?? '';
}

export async function getSavedListings(): Promise<PublicListing[]> {
  const sessionKey = currentSessionKey();
  const { data } = await apiClient.get<ApiSuccess<{ listings: PublicListing[] }>>('/me/saved');
  const listings = data.data.listings;
  savedIdsCache.set(sessionKey, new Set(listings.map((listing) => listing._id)));
  return listings;
}

export async function getSavedListingIds(): Promise<Set<string>> {
  const sessionKey = currentSessionKey();
  const cached = savedIdsCache.get(sessionKey);
  if (cached) return cached;
  if (!savedIdsRequests.has(sessionKey)) {
    savedIdsRequests.set(sessionKey, getSavedListings().then((listings) => new Set(listings.map((listing) => listing._id))).catch((error) => {
      savedIdsRequests.delete(sessionKey);
      throw error;
    }));
  }
  const result = await savedIdsRequests.get(sessionKey)!;
  savedIdsCache.set(sessionKey, result);
  return result;
}

export function isListingSaved(listingId: string): boolean {
  return savedIdsCache.get(currentSessionKey())?.has(listingId) ?? false;
}

export async function saveListing(listingId: string): Promise<void> {
  await apiClient.put(`/me/saved/${listingId}`);
  const sessionKey = currentSessionKey();
  const listings = savedIdsCache.get(sessionKey) ?? new Set<string>();
  listings.add(listingId);
  savedIdsCache.set(sessionKey, listings);
}

export async function unsaveListing(listingId: string): Promise<void> {
  await apiClient.delete(`/me/saved/${listingId}`);
  savedIdsCache.get(currentSessionKey())?.delete(listingId);
}