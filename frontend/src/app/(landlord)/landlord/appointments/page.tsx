import { Suspense } from 'react';
import { AppointmentInbox } from '@/features/appointments/components/AppointmentInbox';

export default function LandlordAppointmentsPage() {
	return <Suspense fallback={<main className="mx-auto max-w-5xl px-6 py-10 text-sm text-gray-500">Đang tải lịch hẹn...</main>}><AppointmentInbox role="landlord" /></Suspense>;
}
