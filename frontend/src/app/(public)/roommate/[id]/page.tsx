'use client';

import { useParams } from 'next/navigation';
import { RoommateDetailWorkspace } from '@/features/roommate/components/RoommateDetailWorkspace';

export default function LegacyRoommateDetailPage() {
	const { id } = useParams<{ id: string }>();
	return <RoommateDetailWorkspace id={id} />;
}
