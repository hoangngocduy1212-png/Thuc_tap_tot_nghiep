import { APPOINTMENT_REMINDER_CONFIG } from '../constants/statuses';
import { Appointment } from '../modules/appointments/appointment.model';
import { createNotification } from '../modules/notifications/notifications.service';

function appointmentTimeText(date: Date): string {
  const time = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  if (day === today) return `${time} hôm nay`;
  const dateText = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).format(date);
  return `${time} ngày ${dateText}`;
}

async function claimReminder(appointmentId: unknown, status: string, key: string, now: Date, dueFilter: Record<string, unknown>) {
  return Appointment.findOneAndUpdate(
    { _id: appointmentId, status, ...dueFilter, reminders: { $not: { $elemMatch: { key } } } },
    { $push: { reminders: { key, sentAt: now } } },
    { new: true },
  ).populate('listingId', 'title').lean();
}

async function sendTo(appointment: NonNullable<Awaited<ReturnType<typeof claimReminder>>>, type: 'appointment_reminder' | 'appointment_deadline' | 'appointment_need_result', title: string, message: (recipient: 'renter' | 'landlord') => string) {
  const listing = appointment.listingId as unknown as { title?: string };
  const name = listing?.title ?? 'tin đăng';
  const time = appointmentTimeText(appointment.time);
  for (const [recipient, userId] of [['renter', appointment.renterId], ['landlord', appointment.landlordId]] as const) {
    await createNotification({
      userId,
      type,
      title,
      message: message(recipient).replace('{listing}', `“${name}”`).replace('{time}', time),
      refType: 'appointment',
      refId: appointment._id,
      refStatus: appointment.status,
    });
  }
}

export async function runAppointmentReminders(now = new Date()): Promise<number> {
  let sent = 0;
  for (const offset of APPOINTMENT_REMINDER_CONFIG.reminderOffsetsMs) {
    const key = `confirmed_${offset / 60_000}m`;
    const upperBound = new Date(now.getTime() + offset);
    const lowerBound = new Date(upperBound.getTime() - APPOINTMENT_REMINDER_CONFIG.scanIntervalMs);
    const due = await Appointment.find({ status: 'confirmed', time: { $gt: lowerBound, $lte: upperBound } }).select('_id').lean();
    for (const item of due) {
      const appointment = await claimReminder(item._id, 'confirmed', key, now, { time: { $gt: lowerBound, $lte: upperBound } });
      if (!appointment) continue;
      const hours = offset / 60_000 === 60 ? '1 giờ' : '24 giờ';
      await sendTo(appointment, 'appointment_reminder', `Nhắc lịch hẹn trước ${hours}`, () => `Bạn có lịch xem phòng {listing} lúc {time}.`);
      sent += 1;
    }
  }

  const responseCutoff = new Date(now.getTime() + APPOINTMENT_REMINDER_CONFIG.responseDeadlineLeadMs);
  const responseDue = await Appointment.find({ status: { $in: ['pending', 'counter'] }, respondBy: { $gt: now, $lte: responseCutoff } }).select('_id status').lean();
  for (const item of responseDue) {
    const key = `response_${item.status}`;
    const appointment = await claimReminder(item._id, item.status, key, now, { respondBy: { $gt: now, $lte: responseCutoff } });
    if (!appointment) continue;
    const recipient = appointment.status === 'pending' ? appointment.landlordId : appointment.renterId;
    const listing = appointment.listingId as unknown as { title?: string };
    const time = appointmentTimeText(appointment.time);
    await createNotification({
      userId: recipient,
      type: 'appointment_deadline',
      title: 'Sắp hết hạn phản hồi lịch hẹn',
      message: `Bạn còn khoảng 2 giờ để phản hồi lịch xem phòng “${listing?.title ?? 'tin đăng'}” lúc ${time}.`,
      refType: 'appointment',
      refId: appointment._id,
      refStatus: appointment.status,
    });
    sent += 1;
  }

  const resultCutoff = new Date(now.getTime() - APPOINTMENT_REMINDER_CONFIG.resultReminderDelayMs);
  const unconfirmedCutoff = new Date(now.getTime() - APPOINTMENT_REMINDER_CONFIG.unconfirmedDelayMs);
  const resultDue = await Appointment.find({ status: 'confirmed', time: { $lte: resultCutoff, $gt: unconfirmedCutoff } }).select('_id').lean();
  for (const item of resultDue) {
    const appointment = await claimReminder(item._id, 'confirmed', 'need_result', now, { time: { $lte: resultCutoff, $gt: unconfirmedCutoff } });
    if (!appointment) continue;
    await sendTo(appointment, 'appointment_need_result', 'Cần chốt kết quả lịch hẹn', (recipient) => recipient === 'landlord'
      ? 'Lịch xem phòng {listing} lúc {time} đã qua hơn 1 giờ. Vui lòng chọn Hoàn thành hoặc Không đến. Sau 48 giờ không ai thao tác, lịch sẽ chuyển Không xác nhận.'
      : 'Lịch xem phòng {listing} lúc {time} đã qua hơn 1 giờ. Nếu đã đến, hãy chọn “Tôi đã đến”. Sau 48 giờ không ai thao tác, lịch sẽ chuyển Không xác nhận.');
    sent += 1;
  }
  return sent;
}

export function startAppointmentReminderJob(): NodeJS.Timeout {
  void runAppointmentReminders().catch((error) => console.error('[job] Không thể gửi nhắc lịch hẹn:', error));
  return setInterval(() => {
    void runAppointmentReminders().catch((error) => console.error('[job] Không thể gửi nhắc lịch hẹn:', error));
  }, APPOINTMENT_REMINDER_CONFIG.scanIntervalMs);
}