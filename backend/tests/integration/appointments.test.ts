import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ACTIVE_USER_STATUS, LANDLORD_ROLE, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { Appointment } from '../../src/modules/appointments/appointment.model';
import { Listing } from '../../src/modules/listings/listing.model';
import { User } from '../../src/modules/users/user.model';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let renterId: mongoose.Types.ObjectId;
let otherRenterId: mongoose.Types.ObjectId;
let landlordId: mongoose.Types.ObjectId;
let otherLandlordId: mongoose.Types.ObjectId;
let listingId: mongoose.Types.ObjectId;
let renterToken: string;
let otherRenterToken: string;
let landlordToken: string;
let otherLandlordToken: string;
const TEST_SECRET = 'vinrent-test-secret-for-appointments';

function tokenFor(id: string, role: string) {
  return jwt.sign({ role }, TEST_SECRET, { subject: id, expiresIn: '1h' });
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_appointments_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_appointments_test');
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  await Promise.all([User.init(), Listing.init(), Appointment.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all([Appointment.deleteMany({}), Listing.deleteMany({}), User.deleteMany({})]);
  const passwordHash = await bcrypt.hash('appointment-test-password-123', 10);
  const [renter, otherRenter, landlord, otherLandlord] = await Promise.all([
    User.create({ email: 'renter-appointment@example.test', passwordHash, name: 'Người thuê A', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'renter-other-appointment@example.test', passwordHash, name: 'Người thuê B', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'landlord-appointment@example.test', passwordHash, name: 'Chủ trọ A', phone: '0901234567', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'landlord-other-appointment@example.test', passwordHash, name: 'Chủ trọ B', phone: '0907654321', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
  ]);
  renterId = renter._id;
  otherRenterId = otherRenter._id;
  landlordId = landlord._id;
  otherLandlordId = otherLandlord._id;
  renterToken = tokenFor(String(renterId), SELF_REGISTER_ROLES[0]);
  otherRenterToken = tokenFor(String(otherRenterId), SELF_REGISTER_ROLES[0]);
  landlordToken = tokenFor(String(landlordId), LANDLORD_ROLE);
  otherLandlordToken = tokenFor(String(otherLandlordId), LANDLORD_ROLE);
  const listing = await Listing.create({
    ownerId: landlordId,
    title: 'Phòng đường Cách Mạng Tháng Tám',
    price: 4_000_000,
    area: 24,
    address: 'Quận 3, TP.HCM',
    status: 'approved',
    roomStatus: 'available',
    deletedAt: null,
    images: [{ url: 'https://example.test/room.jpg', publicId: 'room' }],
    location: { type: 'Point', coordinates: [106.68, 10.78] },
  });
  listingId = listing._id;
});

async function createAppointment(values: { renter?: mongoose.Types.ObjectId; landlord?: mongoose.Types.ObjectId; status?: string; time?: Date; respondBy?: Date } = {}) {
  const renter = values.renter ?? renterId;
  const landlord = values.landlord ?? landlordId;
  return Appointment.create({
    listingId,
    renterId: renter,
    landlordId: landlord,
    time: values.time ?? new Date(Date.now() + 48 * 60 * 60_000),
    respondBy: values.respondBy ?? new Date(Date.now() + 24 * 60 * 60_000),
    status: values.status ?? 'pending',
    note: 'Tôi muốn xem phòng vào cuối tuần.',
  });
}

describe('appointment API', () => {
  it('returns only the authenticated renter appointments with listing details', async () => {
    const ownAppointment = await createAppointment();
    await createAppointment({ renter: otherRenterId });

    const response = await request(app).get('/api/v1/appointments/me').set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(response.body.data.appointments).toHaveLength(1);
    expect(response.body.data.appointments[0]).toMatchObject({
      _id: String(ownAppointment._id),
      listingId: { _id: String(listingId), title: 'Phòng đường Cách Mạng Tháng Tám', address: 'Quận 3, TP.HCM', price: 4_000_000 },
      landlordId: { name: 'Chủ trọ A' },
    });
    expect(response.body.meta.tabCounts).toMatchObject({ upcoming: 1, waiting: 1 });
  });

  it('paginates within the selected renter tab while keeping total tab counts', async () => {
    const upcoming = await createAppointment();
    await createAppointment({ status: 'rejected' });

    const response = await request(app).get('/api/v1/appointments/me?bucket=upcoming').set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(response.body.data.appointments.map((item: { _id: string }) => item._id)).toEqual([String(upcoming._id)]);
    expect(response.body.meta.total).toBe(1);
    expect(response.body.meta.tabCounts.closed).toBe(1);
  });

  it('returns only the authenticated landlord appointments and exposes renter name but not phone', async () => {
    const ownAppointment = await createAppointment();
    await createAppointment({ landlord: otherLandlordId, renter: otherRenterId });

    const response = await request(app).get('/api/v1/landlord/appointments').set('Authorization', `Bearer ${landlordToken}`).expect(200);
    expect(response.body.data.appointments).toHaveLength(1);
    expect(response.body.data.appointments[0]._id).toBe(String(ownAppointment._id));
    expect(response.body.data.appointments[0].renterId).toMatchObject({ name: 'Người thuê A' });
    expect(response.body.data.appointments[0].renterId.phone).toBeUndefined();
    expect(response.body.meta.tabCounts.response).toBe(1);
  });

  it('orders landlord response bucket by the nearest response deadline', async () => {
    const laterDeadline = await createAppointment({ respondBy: new Date(Date.now() + 8 * 60 * 60_000) });
    const earlierDeadline = await createAppointment({ respondBy: new Date(Date.now() + 2 * 60 * 60_000) });

    const response = await request(app).get('/api/v1/landlord/appointments?bucket=response').set('Authorization', `Bearer ${landlordToken}`).expect(200);
    expect(response.body.data.appointments.map((item: { _id: string }) => item._id)).toEqual([String(earlierDeadline._id), String(laterDeadline._id)]);
  });

  it('enforces role guards for each party-specific list and outcome action', async () => {
    const appointment = await createAppointment({ status: 'confirmed', time: new Date('2026-12-17T06:00:00.000Z') });

    await request(app).get('/api/v1/appointments/me').set('Authorization', `Bearer ${landlordToken}`).expect(403);
    await request(app).get('/api/v1/landlord/appointments').set('Authorization', `Bearer ${renterToken}`).expect(403);
    await request(app).post(`/api/v1/appointments/${appointment._id}/arrived`).set('Authorization', `Bearer ${otherRenterToken}`).expect(404);
    await request(app).post(`/api/v1/appointments/${appointment._id}/noshow`).set('Authorization', `Bearer ${otherLandlordToken}`).expect(404);

    await request(app).post(`/api/v1/appointments/${appointment._id}/arrived`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect((await Appointment.findById(appointment._id))?.status).toBe('completed');
  });

  it('allows only appointment parties to use the detail endpoint for notification deep links', async () => {
    const appointment = await createAppointment();
    const renterResponse = await request(app).get(`/api/v1/appointments/${appointment._id}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(renterResponse.body.data.appointment.listingId).toMatchObject({ title: 'Phòng đường Cách Mạng Tháng Tám' });
    expect(renterResponse.body.data.appointment.landlordId).toMatchObject({ name: 'Chủ trọ A' });
    await request(app).get(`/api/v1/appointments/${appointment._id}`).set('Authorization', `Bearer ${otherRenterToken}`).expect(403);
  });

  it('does not allow appointment outcomes before the scheduled visit time', async () => {
    const appointment = await createAppointment({ status: 'confirmed', time: new Date(Date.now() + 60 * 60_000) });

    const response = await request(app).post(`/api/v1/appointments/${appointment._id}/arrived`).set('Authorization', `Bearer ${renterToken}`).expect(400);
    expect(response.body.error.code).toBe('APPOINTMENT_PAST_TIME');
    expect((await Appointment.findById(appointment._id))?.status).toBe('confirmed');
  });

  it('generates appointment slot times in Ho Chi Minh local time independent of server timezone', async () => {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + 48 * 60 * 60_000));
    const response = await request(app).get(`/api/v1/listings/${listingId}/slots?date=${date}`).expect(200);
    expect(response.body.data.slots[0].time).toBe(`${date}T00:00:00.000Z`);
    expect(response.body.data.slots[0].available).toBe(true);
    expect(response.body.data.slots.at(-1).time).toBe(`${date}T14:00:00.000Z`);
  });
});
