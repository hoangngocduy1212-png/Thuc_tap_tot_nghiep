import { apiClient } from '@/lib/apiClient';

export interface ReportPayload {
  targetType: 'listing' | 'review' | 'roommatePost' | 'comment';
  targetId: string;
  reason: 'fake' | 'wrong_price' | 'scam' | 'offensive' | 'spam';
  note?: string;
}

export async function createReport(payload: ReportPayload): Promise<void> {
  await apiClient.post('/reports', payload);
}
