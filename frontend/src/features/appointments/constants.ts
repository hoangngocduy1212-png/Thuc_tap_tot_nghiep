import type { AppointmentStatus } from './types';

export const APPOINTMENT_PENDING_LIMIT = 3;
export const APPOINTMENT_RESPONSE_HOURS = 24;
export const APPOINTMENT_CANCEL_WARNING_HOURS = 2;

export const APPOINTMENT_STATUS_META: Record<AppointmentStatus, { label: string; className: string }> = {
  pending: { label: 'Chờ xác nhận', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  confirmed: { label: 'Đã xác nhận', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  counter: { label: 'Đề xuất giờ khác', className: 'border-orange-200 bg-orange-50 text-orange-800' },
  rejected: { label: 'Từ chối', className: 'border-rose-200 bg-rose-50 text-rose-800' },
  expired: { label: 'Hết hạn', className: 'border-gray-200 bg-gray-100 text-gray-700' },
  completed: { label: 'Hoàn thành', className: 'border-green-200 bg-green-50 text-green-800' },
  noshow: { label: 'Không đến', className: 'border-red-200 bg-red-50 text-red-800' },
  unconfirmed: { label: 'Không xác nhận', className: 'border-slate-200 bg-slate-100 text-slate-700' },
  cancelled: { label: 'Đã hủy', className: 'border-gray-200 bg-gray-50 text-gray-600' },
};