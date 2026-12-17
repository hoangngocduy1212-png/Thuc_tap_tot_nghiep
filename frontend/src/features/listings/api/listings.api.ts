import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { ListingDirections, ListingPage, ListingQuery, ListingReview, PublicListing, PublicListingPin } from '../types';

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

export async function getLandlordListing(id: string): Promise<PublicListing> {
  const { data } = await apiClient.get<ApiSuccess<{ listing: PublicListing }>>(`/landlord/listings/${id}`);
  return data.data.listing;
}

export async function getSimilarListings(id: string): Promise<PublicListing[]> {
  const { data } = await apiClient.get<ApiSuccess<{ listings: PublicListing[] }>>(`/listings/${id}/similar`);
  return data.data.listings;
}

export async function getListingReviews(id: string): Promise<ListingReview[]> {
  const { data } = await apiClient.get<ApiSuccess<{ reviews: ListingReview[] }>>(`/listings/${id}/reviews`, { params: { limit: 50 } });
  return data.data.reviews;
}

export async function getListingReviewEligibility(id: string): Promise<{ canReview: boolean; appointmentId: string | null; review: ListingReview | null }> {
  const { data } = await apiClient.get<ApiSuccess<{ canReview: boolean; appointmentId: string | null; review: ListingReview | null }>>(`/listings/${id}/reviews/eligibility`);
  return data.data;
}

export async function getListingSlots(id: string, date: string): Promise<Array<{ time: string; available: boolean }>> {
  const { data } = await apiClient.get<ApiSuccess<{ slots: Array<{ time: string; available: boolean }> }>>(`/listings/${id}/slots`, { params: { date } });
  return data.data.slots;
}

export async function getListingAvailability(id: string, date: string): Promise<string[]> {
  try {
    const { data } = await apiClient.get<ApiSuccess<{ confirmedTimes: string[] }>>(`/listings/${id}/availability`, { params: { date } });
    return data.data.confirmedTimes;
  } catch {
    return [];
  }
}

export async function getListingDirections(id: string, fromLat: number, fromLng: number): Promise<ListingDirections> {
  const { data } = await apiClient.get<ApiSuccess<ListingDirections>>(`/listings/${id}/directions`, { params: { fromLat, fromLng } });
  return data.data;
}

export async function recordCallClick(id: string): Promise<void> {
  await apiClient.post(`/listings/${id}/call-click`);
}

export async function updateLandlordRoomStatus(id: string, roomStatus: 'available' | 'full'): Promise<void> {
  await apiClient.patch(`/landlord/listings/${id}/room-status`, { roomStatus });
}

export async function setLandlordListingVisibility(id: string, visible: boolean): Promise<void> {
  await apiClient.post(`/landlord/listings/${id}/${visible ? 'show' : 'hide'}`);
}

export async function getLandlordListings(): Promise<PublicListing[]> {
  const { data } = await apiClient.get<ApiSuccess<{ listings: PublicListing[] }>>('/landlord/listings', { params: { page: 1, limit: 50 } });
  return data.data.listings;
}