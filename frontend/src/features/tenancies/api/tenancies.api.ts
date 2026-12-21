import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';

export interface TenancyListingSummary {
  _id: string;
  title: string;
  price: number;
  area: number;
  address: string;
  roomStatus: 'available' | 'full';
  status: string;
  thumbnail: string | null;
}

export interface RenterTenancy {
  _id: string;
  listingId: string;
  status: 'pending' | 'active';
  invitedAt: string;
  respondedAt?: string;
  listing: TenancyListingSummary | null;
}

export async function getMyTenancies(): Promise<{ pending: RenterTenancy[]; active: RenterTenancy[] }> {
  const { data } = await apiClient.get<ApiSuccess<{ pending: RenterTenancy[]; active: RenterTenancy[] }>>('/tenancies/me');
  return data.data;
}

export async function acceptTenancy(id: string): Promise<void> {
  await apiClient.post(`/tenancies/${id}/accept`);
}

export async function declineTenancy(id: string): Promise<void> {
  await apiClient.post(`/tenancies/${id}/decline`);
}
