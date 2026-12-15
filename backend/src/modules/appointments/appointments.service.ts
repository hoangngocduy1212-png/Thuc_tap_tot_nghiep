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

function assertSlot(time: Date): void {
  if (time.getTime() <= Date.now()) throw new AppError(400, ERROR_CODES.APPOINTMENT_PAST_TIME, 'Khung giờ xem phòng đã qua');
  if (time.getSeconds() !== 0 || time.getMilliseconds() !== 0 || time.getMinutes() % env.APPOINTMENT_SLOT_MINUTES !== 0) {
    throw new AppError(400, ERROR_CODES.APPOINTMENT_INVALID_SLOT, `Giờ hẹn phải theo khung ${env.APPOINTMENT_SLOT_MINUTES} phút`);
  }
}

export async function getSlots(listingId: string, date: string) {
  const listing = await Listing.findOne({ _id: listingId, status: LISTING_STATUS[2], deletedAt: null }).select('_id').lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');

  const day = new Date(`${date}T00:00:00`);
  if (Number.isNaN(day.getTime())) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Ngày không hợp lệ');
  const end = new Date(day); end.setDate(end.getDate() + 1);
  const confirmed = await Appointment.find({ listingId, status: 'confirmed', time: { $gte: day, $lt: end } }).select('time').lean();
  const confirmedTimes = new Set(confirmed.map((item) => new Date(item.time).getTime()));

  const slots: Array<{ time: string; available: boolean }> = [];
  const cursor = new Date(day); cursor.setHours(7, 0, 0, 0);
  const close = new Date(day); close.setHours(21, 0, 0, 0);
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
      notification = await createNotification({ userId: listing.ownerId, type: 'appointment_new', refType: 'appointment', refId: appointment._id, session });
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

export async function listMyAppointments(renterId: string, query: { status?: string; page: number; limit: number }) {
  const filter: FilterQuery<typeof Appointment> = { renterId };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.limit;
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort({ time: 1 }).skip(skip).limit(query.limit).populate('listingId', 'title address price').lean(),
    Appointment.countDocuments(filter),
  ]);
  return { appointments, meta: { page: query.page, limit: query.limit, total } };
}

export async function listLandlordAppointments(landlordId: string, query: { status?: string; listingId?: string; page: number; limit: number }) {
  const filter: FilterQuery<typeof Appointment> = { landlordId };
  if (query.status) filter.status = query.status;
  if (query.listingId) filter.listingId = query.listingId;
  const skip = (query.page - 1) * query.limit;
  const [appointments, total] = await Promise.all([
    Appointment.find(filter).sort({ time: 1 }).skip(skip).limit(query.limit).populate('listingId', 'title address price').lean(),
    Appointment.countDocuments(filter),
  ]);
  return { appointments, meta: { page: query.page, limit: query.limit, total } };
}

export async function getAppointment(actorId: string, actorRole: string, id: string) {
  const appointment = await Appointment.findById(id).populate('listingId', 'title address price ownerId').lean();
  if (!appointment) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy lịch hẹn');
  const isParty = String(appointment.renterId) === actorId || String(appointment.landlordId) === actorId;
  if (!isParty) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không thuộc lịch hẹn này');
  return appointment;
}

async function updateState(id: string, landlordId: string | undefined, renterId: string | undefined, allowedFrom: string[], nextStatus: string, changes: Record<string, unknown> = {}) {
  const filter: FilterQuery<typeof Appointment> = { _id: id, status: { $in: allowedFrom } };
  if (landlordId) filter.landlordId = landlordId;
  if (renterId) filter.renterId = renterId;
  const appointment = await Appointment.findOne(filter);
  if (!appointment) throw new AppError(404, ERROR_CODES.INVALID_STATE_TRANSITION, 'Lịch hẹn không tồn tại hoặc trạng thái không hợp lệ');
  Object.assign(appointment, changes, { status: nextStatus });
  await appointment.save();
  const targetId = String(landlordId ? appointment.renterId : appointment.landlordId);
  const notification = await createNotification({ userId: targetId, type: 'appointment_updated', refType: 'appointment', refId: appointment._id });
  await publishNotification(notification);
  return appointment;
}

export const confirmAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['pending'], 'confirmed');
export const rejectAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['pending'], 'rejected');
export const completeAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['confirmed'], 'completed');
export const noShowAppointment = (landlordId: string, id: string) => updateState(id, landlordId, undefined, ['confirmed'], 'noshow');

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
  const notification = await createNotification({ userId: appointment.landlordId, type: 'appointment_updated', refType: 'appointment', refId: appointment._id });
  await publishNotification(notification);
  return appointment;
}

export async function cancelAppointment(actorId: string, id: string) {
  const appointment = await Appointment.findOne({ _id: id, $or: [{ renterId: actorId }, { landlordId: actorId }], status: { $in: ['pending','counter','confirmed'] } });
  if (!appointment) throw new AppError(404, ERROR_CODES.INVALID_STATE_TRANSITION, 'Lịch hẹn không tồn tại hoặc không thể hủy');
  if (appointment.time && appointment.time.getTime() <= Date.now()) throw new AppError(400, ERROR_CODES.APPOINTMENT_PAST_TIME, 'Không thể hủy lịch đã đến giờ');
  appointment.status = 'cancelled'; appointment.cancelledBy = actorId as never; appointment.cancelledAt = new Date();
  await appointment.save();
  const targetId = String(String(appointment.renterId) === actorId ? appointment.landlordId : appointment.renterId);
  const notification = await createNotification({ userId: targetId, type: 'appointment_updated', refType: 'appointment', refId: appointment._id });
  await publishNotification(notification);
  return appointment;
}

export async function arrivedAppointment(renterId: string, id: string) {
  return updateState(id, undefined, renterId, ['confirmed'], 'completed', { completedBy: renterId });
}
