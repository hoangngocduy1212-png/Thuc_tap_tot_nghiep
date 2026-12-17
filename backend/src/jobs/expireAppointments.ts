import { Appointment } from '../modules/appointments/appointment.model';
import { APPOINTMENT_REMINDER_CONFIG } from '../constants/statuses';
import { createNotification } from '../modules/notifications/notifications.service';

export async function expireAppointments(): Promise<number> {
  const now = new Date();
  const expired = await Appointment.find({ status: { $in: ['pending', 'counter'] }, respondBy: { $lte: now } }).lean();
  let count = 0;
  for (const appointment of expired) {
    const updated = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: { $in: ['pending', 'counter'] }, respondBy: { $lte: now } },
      { $set: { status: 'expired' } },
      { new: true },
    ).populate('listingId', 'title').lean();
    if (!updated) continue;
    count += 1;
    const recipients = [String(appointment.renterId), String(appointment.landlordId)];
    for (const recipient of recipients) {
      const listing = updated.listingId as unknown as { title?: string };
      await createNotification({
        userId: recipient,
        type: 'appointment_expired',
        title: 'Lịch hẹn đã hết hạn',
        message: `Lịch xem phòng “${listing?.title ?? 'tin đăng'}” đã hết hạn phản hồi.`,
        refType: 'appointment',
        refId: appointment._id,
        refStatus: 'expired',
      });
    }
  }
  return count;
}

export function startAppointmentExpiryJob(): NodeJS.Timeout {
  void expireAppointments().catch((error) => console.error('[job] Không thể hết hạn lịch hẹn:', error));
  return setInterval(() => {
    void expireAppointments().catch((error) => console.error('[job] Không thể hết hạn lịch hẹn:', error));
  }, APPOINTMENT_REMINDER_CONFIG.scanIntervalMs);
}
