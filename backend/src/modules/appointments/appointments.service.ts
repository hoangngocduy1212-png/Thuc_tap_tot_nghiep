import type { FilterQuery } from 'mongoose';
import { env } from '../../config/env';
import { ERROR_CODES } from '../../constants/errorCodes';
import { LISTING_STATUS, ROOM_STATUS } from '../../constants/statuses';
import { AppError } from '../../utils/appError';
import { withTransaction } from '../../utils/transaction';
import { Listing } from '../listings/listing.model';
import { createNotification, publishNotification } from '../notifications/notifications.service';
import { Appointment } from './appointment.model';

const APPOINTMENT_STATUS = ['pending','confirmed','counter','rejected','expired','completed','noshow','unconfirmed','cancelled'] as const;

function appointmentTimeText(date: Date): string {
  const time = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  if (day === today) return `${time} hôm nay`;
  const dateText = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).format(date);
  return `${time} ngày ${dateText}`;
}

async function notifyAppointment(appointment: { _id: unknown; listingId: unknown; time: Date; proposedTime?: Date | null; status: string }, userIds: Array<string | unknown>, type: 'appointment_new' | 'appointment_updated', title: string, message: string) {
  const listing = await Listing.findById(appointment.listingId).select('title').lean();
  const listingTitle = listing?.title ? `“${listing.title}”` : 'tin đăng';
  const appointmentTime = appointmentTimeText(appointment.proposedTime && appointment.status === 'counter' ? appointment.proposedTime : appointment.time);
  for (const userId of userIds) {
    await createNotification({
      userId: String(userId), type, title,
      message: message.replace('{listing}', listingTitle).replace('{time}', appointmentTime),
      refType: 'appointment', refId: String(appointment._id), refStatus: appointment.status,
    });
  }
}

function assertSlot(time: Date): void {
  if (time.getTime() <= Date.now()) throw new AppError(400, ERROR_CODES.APPOINTMENT_PAST_TIME, 'Khung giờ xem phòng đã qua');
  if (time.getSeconds() !== 0 || time.getMilliseconds() !== 0 || time.getMinutes() % env.APPOINTMENT_SLOT_MINUTES !== 0) {
    throw new AppError(400, ERROR_CODES.APPOINTMENT_INVALID_SLOT, `Giờ hẹn phải theo khung ${env.APPOINTMENT_SLOT_MINUTES} phút`);
  }
}

export async function getSlots(listingId: string, date: string) {
  const listing = await Listing.findOne({ _id: listingId, status: LISTING_STATUS[2], deletedAt: null }).select('_id').lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');

  const [year, month, dayOfMonth] = date.split('-').map(Number);
  const day = new Date(Date.UTC(year, month - 1, dayOfMonth, 0) - 7 * 60 * 60 * 1000);
  if (Number.isNaN(day.getTime()) || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(day) !== date) {
    throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Ngày không hợp lệ');
  }
  const end = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  const confirmed = await Appointment.find({ listingId, status: 'confirmed', time: { $gte: day, $lt: end } }).select('time').lean();
  const confirmedTimes = new Set(confirmed.map((item) => new Date(item.time).getTime()));

  const slots: Array<{ time: string; available: boolean }> = [];
  const cursor = new Date(day.getTime() + 7 * 60 * 60 * 1000);
  const close = new Date(day.getTime() + 21 * 60 * 60 * 1000);
  while (cursor <= close) {
    const value = new Date(cursor);
    slots.push({ time: value.toISOString(), available: value.getTime() > Date.now() && !confirmedTimes.has(value.getTime()) });
    cursor.setMinutes(cursor.getMinutes() + env.APPOINTMENT_SLOT_MINUTES);
  }
  return slots;
}

export async function createAppointment(renterId: string, listingId: string, time: string, note?: string) {
  const requestedTime = new Date(time);
  assertSlot(requestedTime);

  let created: unknown;
  let notification: unknown;
  try {
    await withTransaction(async (session) => {
      const listing = await Listing.findOne({ _id: listingId, status: LISTING_STATUS[2], roomStatus: ROOM_STATUS[0], deletedAt: null }).session(session);
      if (!listing) throw new AppError(400, ERROR_CODES.LISTING_NOT_AVAILABLE, 'Tin không còn hiển thị hoặc đã hết phòng');

      const waitingCount = await Appointment.countDocuments({ renterId, status: { $in: ['pending', 'counter'] } }).session(session);
      if (waitingCount >= env.APPOINTMENT_PENDING_LIMIT) {
        throw new AppError(409, ERROR_CODES.APPOINTMENT_LIMIT_EXCEEDED, `Bạn đã đủ ${env.APPOINTMENT_PENDING_LIMIT} lịch đang chờ`);
      }
      const taken = await Appointment.findOne({ listingId, time: requestedTime, status: 'confirmed' }).session(session);
      if (taken) throw new AppError(409, ERROR_CODES.APPOINTMENT_SLOT_TAKEN, 'Khung giờ đã có lịch xác nhận');

      const now = new Date();
      const responseLimit = new Date(now.getTime() + env.APPOINTMENT_RESPONSE_HOURS * 60 * 60 * 1000);
      const respondBy = new Date(Math.min(responseLimit.getTime(), requestedTime.getTime()));
      const [appointment] = await Appointment.create([{ listingId, renterId, landlordId: listing.ownerId, time: requestedTime, note, status: 'pending', respondBy }], { session });
      created = appointment;
      notification = await createNotification({
        userId: listing.ownerId, type: 'appointment_new', title: 'Lịch hẹn mới',
        message: `Người thuê vừa đặt lịch xem phòng “${listing.title}” lúc ${appointmentTimeText(requestedTime)}.`,
        refType: 'appointment', refId: appointment._id, refStatus: 'pending', session,
      });
    });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      throw new AppError(409, ERROR_CODES.APPOINTMENT_SLOT_TAKEN, 'Khung giờ đã có lịch xác nhận');
    }
    throw error;
  }
  await publishNotification(notification);
  return created;
}

export async function listMyAppointments(renterId: string, query: { status?: string; bucket?: string; page: number; limit: number }) {
  const now = new Date();
  const bucketFilters: Record<string, FilterQuery<typeof Appointment>> = {
    action: { $or: [{ status: 'counter', respondBy: { $gt: now } }, { status: 'confirmed', time: { $lte: now } }] },
    upcoming: { $or: [{ status: 'pending', respondBy: { $gt: now } }, { status: 'confirmed', time: { $gt: now } }] },
    done: { status: 'completed' },
    closed: { $or: [
      { status: { $in: ['rejected', 'expired', 'cancelled', 'noshow', 'unconfirmed'] } },
      { status: 'pending', respondBy: { $lte: now } },
      { status: 'counter', respondBy: { $lte: now } },
    ] },
  };
  const filter: FilterQuery<typeof Appointment> = {
    renterId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.bucket && bucketFilters[query.bucket] ? { $and: [bucketFilters[query.bucket]] } : {}),
  };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.limit;
  const count = (extra: FilterQuery<typeof Appointment>) => Appointment.countDocuments({ renterId, ...extra });
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort(query.bucket === 'closed' ? { time: -1 } : { time: 1 }).skip(skip).limit(query.limit)
      .populate('listingId', 'title address price images location status roomStatus deletedAt')
      .populate('landlordId', 'name').lean(),
    Appointment.countDocuments(filter),
  ]);
  const [counter, pending, confirmedPast, confirmedFuture, completed, terminal, expiredPending, expiredCounter, waiting] = await Promise.all([
    count({ status: 'counter', respondBy: { $gt: now } }),
    count({ status: 'pending', respondBy: { $gt: now } }),
    count({ status: 'confirmed', time: { $lte: now } }),
    count({ status: 'confirmed', time: { $gt: now } }),
    count({ status: 'completed' }),
    count({ status: { $in: ['rejected', 'expired', 'cancelled', 'noshow', 'unconfirmed'] } }),
    count({ status: 'pending', respondBy: { $lte: now } }),
    count({ status: 'counter', respondBy: { $lte: now } }),
    count({ status: { $in: ['pending', 'counter'] } }),
  ]);
  return {
    appointments,
    meta: {
      page: query.page, limit: query.limit, total,
      tabCounts: { action: counter + confirmedPast, upcoming: pending + confirmedFuture, done: completed, closed: terminal + expiredPending + expiredCounter, waiting },
    },
  };
}

export async function listLandlordAppointments(landlordId: string, query: { status?: string; bucket?: string; listingId?: string; page: number; limit: number }) {
  const now = new Date();
  const bucketFilters: Record<string, FilterQuery<typeof Appointment>> = {
    response: { status: 'pending', respondBy: { $gt: now } },
    upcoming: { $or: [{ status: 'counter', respondBy: { $gt: now } }, { status: 'confirmed', time: { $gt: now } }] },
    result: { status: 'confirmed', time: { $lte: now } },
    closed: { $or: [
      { status: { $in: ['rejected', 'expired', 'completed', 'noshow', 'unconfirmed', 'cancelled'] } },
      { status: 'pending', respondBy: { $lte: now } },
      { status: 'counter', respondBy: { $lte: now } },
    ] },
  };
  const filter: FilterQuery<typeof Appointment> = {
    landlordId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.listingId ? { listingId: query.listingId } : {}),
    ...(query.bucket && bucketFilters[query.bucket] ? { $and: [bucketFilters[query.bucket]] } : {}),
  };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.limit;
  const count = (extra: FilterQuery<typeof Appointment>) => Appointment.countDocuments({ landlordId, ...(query.listingId ? { listingId: query.listingId } : {}), ...extra });
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort(query.bucket === 'response' ? { respondBy: 1, time: 1 } : query.bucket === 'closed' ? { time: -1 } : { time: 1 }).skip(skip).limit(query.limit)
      .populate('listingId', 'title address price images location status roomStatus deletedAt')
      .populate('renterId', 'name').lean(),
    Appointment.countDocuments(filter),
  ]);
  const [pending, counter, confirmedFuture, confirmedPast, terminal, expiredPending, expiredCounter] = await Promise.all([
    count({ status: 'pending', respondBy: { $gt: now } }),
    count({ status: 'counter', respondBy: { $gt: now } }),
    count({ status: 'confirmed', time: { $gt: now } }),
    count({ status: 'confirmed', time: { $lte: now } }),
    count({ status: { $in: ['rejected', 'expired', 'completed', 'noshow', 'unconfirmed', 'cancelled'] } }),
    count({ status: 'pending', respondBy: { $lte: now } }),
    count({ status: 'counter', respondBy: { $lte: now } }),
  ]);
  return {
    appointments,
    meta: {
      page: query.page, limit: query.limit, total,
      tabCounts: { response: pending, upcoming: counter + confirmedFuture, result: confirmedPast, closed: terminal + expiredPending + expiredCounter },
    },
  };
}

export async function getAppointment(actorId: string, actorRole: string, id: string) {
  const appointment = await Appointment.findById(id)
    .populate('listingId', 'title address price images location status roomStatus deletedAt ownerId')
    .populate('renterId', 'name')
    .populate('landlordId', 'name').lean();
  if (!appointment) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy lịch hẹn');
  const renter = appointment.renterId as unknown as { _id?: unknown };
  const landlord = appointment.landlordId as unknown as { _id?: unknown };
  const isParty = String(renter?._id ?? renter) === actorId || String(landlord?._id ?? landlord) === actorId;
  if (!isParty) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không thuộc lịch hẹn này');
  return appointment;
}

async function updateState(id: string, landlordId: string | undefined, renterId: string | undefined, allowedFrom: string[], nextStatus: string, changes: Record<string, unknown> = {}, requireVisitTimePassed = false) {
  const filter: FilterQuery<typeof Appointment> = { _id: id, status: { $in: allowedFrom } };
  if (landlordId) filter.landlordId = landlordId;
  if (renterId) filter.renterId = renterId;
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, ERROR_CODES.INVALID_STATE_TRANSITION, 'Lịch hẹn không tồn tại hoặc trạng thái không hợp lệ');
  if (requireVisitTimePassed && appointment.time.getTime() > Date.now()) {
    throw new AppError(400, ERROR_CODES.APPOINTMENT_PAST_TIME, 'Chỉ có thể chốt kết quả sau giờ hẹn');
  }
  Object.assign(appointment, changes, { status: nextStatus });
  await appointment.save();
  const targetId = landlordId ? appointment.renterId : appointment.landlordId;
  const messages: Record<string, { title: string; message: string }> = {
    confirmed: { title: 'Lịch hẹn đã xác nhận', message: 'Lịch xem phòng {listing} lúc {time} đã được xác nhận.' },
    rejected: { title: 'Lịch hẹn bị từ chối', message: 'Yêu cầu xem phòng {listing} lúc {time} đã bị từ chối.' },
    counter: { title: 'Đề xuất giờ hẹn mới', message: 'Chủ trọ đề xuất xem phòng {listing} lúc {time}.' },
    completed: { title: 'Lịch hẹn đã hoàn thành', message: 'Lịch xem phòng {listing} lúc {time} đã được chốt Hoàn thành.' },
    noshow: { title: 'Lịch hẹn đã chốt không đến', message: 'Lịch xem phòng {listing} lúc {time} đã được chốt Không đến.' },
  };
  const content = messages[nextStatus] ?? { title: 'Lịch hẹn đã cập nhật', message: 'Lịch xem phòng {listing} lúc {time} đã được cập nhật.' };
  await notifyAppointment(appointment, [targetId], 'appointment_updated', content.title, content.message);
  return appointment;
}

export const confirmAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['pending'], 'confirmed');
export const rejectAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['pending'], 'rejected');
export const completeAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['confirmed'], 'completed', {}, true);
export const noShowAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['confirmed'], 'noshow', {}, true);

export async function counterAppointment(landlordId: string, id: string, proposedTime: string) {
  const time = new Date(proposedTime); assertSlot(time);
  return updateState(id, landlordId, undefined, ['pending'], 'counter', { proposedTime: time, respondBy: new Date(Math.min(Date.now() + env.APPOINTMENT_RESPONSE_HOURS * 60 * 60 * 1000, time.getTime())) });
}

export async function acceptCounter(renterId: string, id: string) {
  const appointment = await Appointment.findOne({ _id: id, renterId, status: 'counter' });
  if (!appointment?.proposedTime) throw new AppError(404, ERROR_CODES.INVALID_STATE_TRANSITION, 'Không tìm thấy đề xuất giờ hợp lệ');
  const taken = await Appointment.findOne({ listingId: appointment.listingId, time: appointment.proposedTime, status: 'confirmed', _id: { $ne: appointment._id } });
  if (taken) throw new AppError(409, ERROR_CODES.APPOINTMENT_SLOT_TAKEN, 'Khung giờ đã có lịch xác nhận');
  appointment.time = appointment.proposedTime; appointment.status = 'confirmed';
  await appointment.save();
  await notifyAppointment(appointment, [appointment.landlordId], 'appointment_updated', 'Đã đồng ý giờ hẹn mới', 'Người thuê đã đồng ý lịch xem phòng {listing} lúc {time}.');
  return appointment;
}

export async function cancelAppointment(actorId: string, id: string) {
  const appointment = await Appointment.findOne({ _id: id, $or: [{ renterId: actorId }, { landlordId: actorId }], status: { $in: ['pending','counter','confirmed'] } });
  if (!appointment) throw new AppError(404, ERROR_CODES.INVALID_STATE_TRANSITION, 'Lịch hẹn không tồn tại hoặc không thể hủy');
  if (appointment.time && appointment.time.getTime() <= Date.now()) throw new AppError(400, ERROR_CODES.APPOINTMENT_PAST_TIME, 'Không thể hủy lịch đã đến giờ');
  appointment.status = 'cancelled'; appointment.cancelledBy = actorId as never; appointment.cancelledAt = new Date();
  await appointment.save();
  const targetId = String(appointment.renterId) === actorId ? appointment.landlordId : appointment.renterId;
  await notifyAppointment(appointment, [targetId], 'appointment_updated', 'Lịch hẹn đã hủy', 'Lịch xem phòng {listing} lúc {time} đã bị hủy.');
  return appointment;
}

export async function arrivedAppointment(renterId: string, id: string) {
  return updateState(id, undefined, renterId, ['confirmed'], 'completed', { completedBy: renterId }, true);
}
