import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';

export interface AppointmentSummary {
  _id: string;
  listingId: string;
  time: string;
  status: 'pending' | 'confirmed' | 'counter' | 'rejected' | 'completed' | 'cancelled' | 'expired' | 'noshow' | 'unconfirmed';
}

export async function getMyAppointments(): Promise<AppointmentSummary[]> {
  try {
    const { data } = await apiClient.get<ApiSuccess<{ appointments: AppointmentSummary[] }>>('/appointments/me');
    return data.data.appointments;
  } catch {
    return [];
  }
}

export async function createAppointment(payload: { listingId: string; time: string; note?: string }): Promise<AppointmentSummary> {
  const { data } = await apiClient.post<ApiSuccess<{ appointment: AppointmentSummary }>>('/appointments', payload);
  return data.data.appointment;
}
