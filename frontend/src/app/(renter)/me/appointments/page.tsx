import { Suspense } from 'react';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { PageContainer } from '@/components/layout/PageContainer';
import { AppointmentInbox } from '@/features/appointments/components/AppointmentInbox';
import { AppointmentCardSkeleton } from '@/features/appointments/components/AppointmentCardSkeleton';

export default function RenterAppointmentsPage() {
	return <Suspense fallback={<><PublicNavigation /><PageContainer><div className="space-y-4" aria-label="Đang tải lịch hẹn">{[0, 1, 2].map((item) => <AppointmentCardSkeleton key={item} compact />)}</div></PageContainer></>}><AppointmentInbox role="renter" /></Suspense>;
}
