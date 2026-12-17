import { APPOINTMENT_REMINDER_CONFIG } from '../constants/statuses';
import { Appointment } from '../modules/appointments/appointment.model';
import { createNotification } from '../modules/notifications/notifications.service';

export async function markUnconfirmedAppointments(now = new Date()): Promise<number> {
	const cutoff = new Date(now.getTime() - APPOINTMENT_REMINDER_CONFIG.unconfirmedDelayMs);
	const due = await Appointment.find({ status: 'confirmed', time: { $lte: cutoff } }).select('_id').lean();
	let count = 0;

	for (const candidate of due) {
		const appointment = await Appointment.findOneAndUpdate(
			{ _id: candidate._id, status: 'confirmed', time: { $lte: cutoff } },
			{ $set: { status: 'unconfirmed' } },
			{ new: true },
		).populate('listingId', 'title').lean();
		if (!appointment) continue;
		count += 1;

		const listing = appointment.listingId as unknown as { title?: string };
		const message = `Lịch xem phòng “${listing?.title ?? 'tin đăng'}” đã chuyển Không xác nhận. Nếu cần hỗ trợ, người thuê có thể liên hệ Chăm sóc khách hàng.`;
		for (const userId of [appointment.renterId, appointment.landlordId]) {
			await createNotification({
				userId,
				type: 'appointment_unconfirmed',
				title: 'Lịch hẹn không được xác nhận',
				message,
				refType: 'appointment',
				refId: appointment._id,
				refStatus: 'unconfirmed',
			});
		}
	}
	return count;
}

export function startUnconfirmedAppointmentJob(): NodeJS.Timeout {
	void markUnconfirmedAppointments().catch((error) => console.error('[job] Không thể chốt lịch không xác nhận:', error));
	return setInterval(() => {
		void markUnconfirmedAppointments().catch((error) => console.error('[job] Không thể chốt lịch không xác nhận:', error));
	}, APPOINTMENT_REMINDER_CONFIG.scanIntervalMs);
}
