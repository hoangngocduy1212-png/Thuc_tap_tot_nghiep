import { Appointment } from '../modules/appointments/appointment.model';
import { createNotification, publishNotification } from '../modules/notifications/notifications.service';

export async function expireAppointments(): Promise<number> {
  const expired = await Appointment.find({ status: { $in: ['pending', 'counter'] }, respondBy: { $lte: new Date() } }).lean();
  let count = 0;
  for (const appointment of expired) {
    const result = await Appointment.updateOne({ _id: appointment._id, status: { $in: ['pending', 'counter'] } }, { $set: { status: 'expired' } });
    if (result.modifiedCount !== 1) continue;
    count += 1;
    const recipients = [String(appointment.renterId), String(appointment.landlordId)];
    for (const recipient of recipients) {
      const notification = await createNotification({ userId: recipient, type: 'appointment_updated', refType: 'appointment', refId: appointment._id });
      await publishNotification(notification);
    }
  }
  return count;
}

export function startAppointmentExpiryJob(): NodeJS.Timeout {
  void expireAppointments().catch((error) => console.error('[job] Không thể hết hạn lịch hẹn:', error));
  return setInterval(() => {
    void expireAppointments().catch((error) => console.error('[job] Không thể hết hạn lịch hẹn:', error));
  }, 60_000);
}
