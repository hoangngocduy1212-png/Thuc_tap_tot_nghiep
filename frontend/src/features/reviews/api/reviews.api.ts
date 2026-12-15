import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';

export interface CreateReviewPayload {
  appointmentId: string;
  rating: number;
  comment: string;
}

export async function createListingReview(listingId: string, payload: CreateReviewPayload): Promise<void> {
  await apiClient.post<ApiSuccess<unknown>>(`/listings/${listingId}/reviews`, payload);
}

export async function updateReview(reviewId: string, payload: { rating: number; comment: string }): Promise<void> {
  await apiClient.put(`/reviews/${reviewId}`, payload);
}
