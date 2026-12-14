import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';

export interface Area {
  id: string;
  code: string | null;
  name: string;
  type: string;
  parentId: string | null;
}

export async function getAreas(params: { level?: string; type?: string; limit?: number } = {}): Promise<Area[]> {
  const limit = params.limit ?? 50;
  const areas: Area[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (areas.length < total) {
    const { data } = await apiClient.get<ApiSuccess<Area[]> & { meta?: { total?: number } }>('/areas', {
      params: { ...params, page, limit },
    });
    areas.push(...data.data);
    total = data.meta?.total ?? areas.length;
    if (data.data.length < limit) break;
    page += 1;
  }
  return areas;
}