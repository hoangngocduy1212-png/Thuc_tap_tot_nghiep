import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess } from '@/features/auth/types';
import type { AppointmentBucket, AppointmentItem, AppointmentPageData } from '../types';

export type AppointmentSummary = AppointmentItem;

export async function getMyAppointmentsPage(page = 1, limit = 20, bucket?: AppointmentBucket): Promise<AppointmentPageData> {
  const { data } = await apiClient.get<ApiSuccess<{ appointments: AppointmentItem[] }> & { meta?: AppointmentPageData['meta'] }>('/appointments/me', { params: { page, limit, ...(bucket ? { bucket } : {}) } });
  return { appointments: data.data.appointments, meta: data.meta ?? { page, limit, total: data.data.appointments.length } };
}

export async function getMyAppointments(): Promise<AppointmentSummary[]> {
  return (await getMyAppointmentsPage(1, 50)).appointments;
}

export async function getLandlordAppointmentsPage(page = 1, limit = 20, listingId?: string, bucket?: AppointmentBucket): Promise<AppointmentPageData> {
  const { data } = await apiClient.get<ApiSuccess<{ appointments: AppointmentItem[] }> & { meta?: AppointmentPageData['meta'] }>('/landlord/appointments', { params: { page, limit, ...(listingId ? { listingId } : {}), ...(bucket ? { bucket } : {}) } });
  return { appointments: data.data.appointments, meta: data.meta ?? { page, limit, total: data.data.appointments.length } };
}

export async function getLandlordAppointments(): Promise<AppointmentSummary[]> {
  return (await getLandlordAppointmentsPage(1, 50)).appointments;
}

export async function getAppointment(id: string): Promise<AppointmentItem> {
  const { data } = await apiClient.get<ApiSuccess<{ appointment: AppointmentItem }>>(`/appointments/${id}`);
  return data.data.appointment;
}

export type AppointmentAction = 'confirm' | 'reject' | 'accept-counter' | 'cancel' | 'complete' | 'noshow' | 'arrived' | 'counter';

export async function updateAppointment(id: string, action: AppointmentAction, payload?: { proposedTime: string }): Promise<AppointmentItem | undefined> {
  const { data } = await apiClient.post<ApiSuccess<{ appointment?: AppointmentItem }>>(`/appointments/${id}/${action}`, payload);
  return data.data.appointment;
}

export async function createAppointment(payload: { listingId: string; time: string; note?: string }): Promise<AppointmentSummary> {
  const { data } = await apiClient.post<ApiSuccess<{ appointment: AppointmentSummary }>>('/appointments', payload);
  return data.data.appointment;
}
