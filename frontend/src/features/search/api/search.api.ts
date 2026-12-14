import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { PublicListing } from '@/features/listings/types';

export interface AiSearchResult {
  mode: 'ai' | 'clarify' | 'fallback';
  criteria?: Record<string, unknown>;
  results?: Array<{ listing: PublicListing; score?: number; reason?: string }>;
  question?: string;
  options?: Array<{ areaId: string; name: string }>;
  message?: string;
  prefilledFilter?: Record<string, unknown>;
  meta?: { page: number; limit: number; total: number };
}

export async function searchWithAi(query: string): Promise<AiSearchResult> {
  const { data } = await apiClient.post<ApiSuccess<AiSearchResult>>('/search/ai', { query });
  return data.data;
}