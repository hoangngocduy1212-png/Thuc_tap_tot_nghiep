import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { ListingPage, ListingQuery, PublicListing, PublicListingPin } from '../types';

export async function getPublicListings(params: ListingQuery = {}): Promise<ListingPage> {
  const { data } = await apiClient.get<ApiSuccess<{ listings: ListingPage['listings'] }> & { meta?: ListingPage['meta'] }>('/listings', { params });
  return { listings: data.data.listings, meta: data.meta ?? { page: 1, limit: 20, total: data.data.listings.length } };
}

export async function getMapListings(params: ListingQuery = {}): Promise<{ listings: PublicListingPin[]; meta: ListingPage['meta'] }> {
  const { data } = await apiClient.get<ApiSuccess<{ listings: PublicListingPin[] }> & { meta?: ListingPage['meta'] }>('/listings/map', { params });
  return { listings: data.data.listings, meta: data.meta ?? { page: 1, limit: 20, total: data.data.listings.length } };
}

export async function getPublicListing(id: string): Promise<PublicListing> {
  const { data } = await apiClient.get<ApiSuccess<{ listing: PublicListing }>>(`/listings/${id}`);
  return data.data.listing;
}