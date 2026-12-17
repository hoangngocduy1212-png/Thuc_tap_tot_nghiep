import { APPOINTMENT_STATUS_META } from '@/features/appointments/constants';
import type { AppointmentStatus } from '@/features/appointments/types';

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const meta = APPOINTMENT_STATUS_META[status];
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold leading-4 ${meta.className}`}>{meta.label}</span>;
}