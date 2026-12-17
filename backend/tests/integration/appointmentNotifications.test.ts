import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Appointment } from '../../src/modules/appointments/appointment.model';
import { Listing } from '../../src/modules/listings/listing.model';
import { Notification } from '../../src/modules/notifications/notification.model';
import { runAppointmentReminders } from '../../src/jobs/appointmentReminders';
import { expireAppointments } from '../../src/jobs/expireAppointments';
import { markUnconfirmedAppointments } from '../../src/jobs/markUnconfirmedAppointments';

let mongo: MongoMemoryServer;
let renterId: mongoose.Types.ObjectId;
let landlordId: mongoose.Types.ObjectId;
let listingId: mongoose.Types.ObjectId;

async function createAppointment(values: Partial<{
  status: string;
  time: Date;
  respondBy: Date;
}> = {}) {
  return Appointment.create({
    listingId,
    renterId,
    landlordId,
    status: values.status ?? 'confirmed',
    time: values.time ?? new Date(Date.now() + 30 * 60_000),
    respondBy: values.respondBy,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Appointment.init(), Listing.init(), Notification.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([Appointment.deleteMany({}), Listing.deleteMany({}), Notification.deleteMany({})]);
  renterId = new mongoose.Types.ObjectId();
  landlordId = new mongoose.Types.ObjectId();
  const listing = await Listing.create({ ownerId: landlordId, title: 'Phòng gần trung tâm', status: 'approved', roomStatus: 'available' });
  listingId = listing._id;
});

describe('appointment notifications', () => {
  it('claims a scheduled reminder only once across repeated cron runs', async () => {
    const now = new Date();
    const appointment = await createAppointment({ time: new Date(now.getTime() + 24 * 60 * 60_000 - 30_000) });

    expect(await runAppointmentReminders(now)).toBe(1);
    expect(await runAppointmentReminders(now)).toBe(0);
    expect(await Notification.countDocuments({ refId: appointment._id, type: 'appointment_reminder' })).toBe(2);
    expect((await Appointment.findById(appointment._id).lean())?.reminders).toHaveLength(1);
  });

  it('does not send a reminder for a cancelled appointment', async () => {
    const now = new Date();
    const appointment = await createAppointment({ status: 'cancelled', time: new Date(now.getTime() + 24 * 60 * 60_000 - 30_000) });

    expect(await runAppointmentReminders(now)).toBe(0);
    expect(await Notification.countDocuments({ refId: appointment._id })).toBe(0);
  });

  it('sends response deadlines only to the party who must respond', async () => {
    const now = new Date();
    const pending = await createAppointment({ status: 'pending', respondBy: new Date(now.getTime() + 90 * 60_000) });
    const counter = await createAppointment({ status: 'counter', respondBy: new Date(now.getTime() + 90 * 60_000) });

    await runAppointmentReminders(now);
    const notices = await Notification.find({ type: 'appointment_deadline' }).lean();
    expect(notices).toHaveLength(2);
    expect(notices.find((notice) => String(notice.refId) === String(pending._id))?.userId.toString()).toBe(String(landlordId));
    expect(notices.find((notice) => String(notice.refId) === String(counter._id))?.userId.toString()).toBe(String(renterId));
  });

  it('expires a response and notifies both parties exactly once', async () => {
    const appointment = await createAppointment({ status: 'pending', respondBy: new Date(Date.now() - 60_000) });

    expect(await expireAppointments()).toBe(1);
    expect(await expireAppointments()).toBe(0);
    expect((await Appointment.findById(appointment._id).lean())?.status).toBe('expired');
    const notices = await Notification.find({ refId: appointment._id, type: 'appointment_expired' }).lean();
    expect(notices.map((notice) => notice.userId.toString()).sort()).toEqual([String(landlordId), String(renterId)].sort());
  });

  it('moves a stale confirmed appointment to unconfirmed and notifies both parties', async () => {
    const now = new Date();
    const appointment = await createAppointment({ time: new Date(now.getTime() - 48 * 60 * 60_000 - 1) });

    expect(await markUnconfirmedAppointments(now)).toBe(1);
    expect(await markUnconfirmedAppointments(now)).toBe(0);
    const notices = await Notification.find({ refId: appointment._id, type: 'appointment_unconfirmed' }).lean();
    expect(notices.map((notice) => notice.userId.toString()).sort()).toEqual([String(landlordId), String(renterId)].sort());
  });
});