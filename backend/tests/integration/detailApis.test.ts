import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let repl: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let Listing: typeof import('../../src/modules/listings/listing.model').Listing;
let Appointment: typeof import('../../src/modules/appointments/appointment.model').Appointment;
let Review: typeof import('../../src/modules/reviews/review.model').Review;
let Report: typeof import('../../src/modules/reports/report.model').Report;
let renterToken: string;
let landlordToken: string;
let renterId: string;
let landlordId: string;
let listingId: string;

const secret = 'detail-apis-test-secret-123';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = secret;
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = repl.getUri('vinrent_detail_test');
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ Listing } = await import('../../src/modules/listings/listing.model'));
  ({ Appointment } = await import('../../src/modules/appointments/appointment.model'));
  ({ Review } = await import('../../src/modules/reviews/review.model'));
  ({ Report } = await import('../../src/modules/reports/report.model'));
  await Promise.all([User.init(), Listing.init(), Appointment.init(), Review.init(), Report.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  await repl.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Listing.deleteMany({}), Appointment.deleteMany({}), Review.deleteMany({}), Report.deleteMany({})]);
  const hash = await bcrypt.hash('detail-test-password', 10);
  const [renter, landlord] = await Promise.all([
    User.create({ email: 'renter-detail@test.local', passwordHash: hash, name: 'Người thuê', role: 'renter', status: 'active', emailVerified: true }),
    User.create({ email: 'landlord-detail@test.local', passwordHash: hash, name: 'Chủ trọ', phone: '0901234567', role: 'landlord', status: 'active', emailVerified: true }),
  ]);
  renterId = String(renter._id); landlordId = String(landlord._id);
  renterToken = jwt.sign({ role: 'renter' }, secret, { subject: renterId, expiresIn: '1h' });
  landlordToken = jwt.sign({ role: 'landlord' }, secret, { subject: landlordId, expiresIn: '1h' });
  const listing = await Listing.create({ ownerId: landlord._id, title: 'Phòng chính', description: 'Mô tả', price: 2_500_000, area: 25, address: 'Thủ Đức', areaId: new mongoose.Types.ObjectId(), location: { type: 'Point', coordinates: [106.7, 10.8] }, images: [{ url: 'https://example.com/1.jpg', publicId: `vinrent/listings/${landlordId}/1` }], status: 'approved', roomStatus: 'available' });
  listingId = String(listing._id);
});

describe('listing detail APIs', () => {
  it('returns only approved available near-price listings for similar', async () => {
    const approvedSameArea = await Listing.create({ ownerId: landlordId, title: 'Tương tự 1', price: 2_600_000, area: 24, areaId: (await Listing.findById(listingId).lean())?.areaId, status: 'approved', roomStatus: 'available' });
    await Listing.create({ ownerId: landlordId, title: 'Hết phòng', price: 2_400_000, area: 20, areaId: (await Listing.findById(listingId).lean())?.areaId, status: 'approved', roomStatus: 'full' });
    await Listing.create({ ownerId: landlordId, title: 'Chưa duyệt', price: 2_400_000, area: 20, areaId: (await Listing.findById(listingId).lean())?.areaId, status: 'pending', roomStatus: 'available' });
    const response = await request(app).get(`/api/v1/listings/${listingId}/similar`).expect(200);
    expect(response.body.data.listings.map((item: { _id: string }) => item._id)).toContain(String(approvedSameArea._id));
    expect(response.body.data.listings.map((item: { title: string }) => item.title)).not.toContain('Hết phòng');
    expect(response.body.data.listings.map((item: { title: string }) => item.title)).not.toContain('Chưa duyệt');
  });

  it('rejects more than 3 pending/counter appointments and rejects duplicate confirmed slot', async () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000); future.setMinutes(future.getMinutes() - future.getMinutes() % 30, 0, 0);
    for (let i = 0; i < 3; i++) {
      await Appointment.create({ listingId, renterId, landlordId, time: new Date(future.getTime() + i * 3600_000), status: i === 0 ? 'pending' : 'counter', respondBy: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    }
    const over = await request(app).post('/api/v1/appointments').set('Authorization', `Bearer ${renterToken}`).send({ listingId, time: new Date(future.getTime() + 4 * 3600_000).toISOString() }).expect(409);
    expect(over.body.error.code).toBe('APPOINTMENT_LIMIT_EXCEEDED');

    const confirmedTime = new Date(future.getTime() + 5 * 3600_000); confirmedTime.setMinutes(confirmedTime.getMinutes() - confirmedTime.getMinutes() % 30, 0, 0);
    await Appointment.create({ listingId, renterId, landlordId, time: confirmedTime, status: 'confirmed', respondBy: new Date(Date.now() + 3600_000) });
    await Appointment.deleteMany({ renterId, status: { $in: ['pending', 'counter'] } });
    const taken = await request(app).post('/api/v1/appointments').set('Authorization', `Bearer ${renterToken}`).send({ listingId, time: confirmedTime.toISOString() }).expect(409);
    expect(taken.body.error.code).toBe('APPOINTMENT_SLOT_TAKEN');
  });

  it('blocks review without completed appointment and blocks duplicate review', async () => {
    const blocked = await request(app).post(`/api/v1/listings/${listingId}/reviews`).set('Authorization', `Bearer ${renterToken}`).send({ appointmentId: new mongoose.Types.ObjectId().toString(), rating: 5, comment: 'Tốt' }).expect(403);
    expect(blocked.body.error.code).toBe('REVIEW_NOT_ALLOWED');

    const appointment = await Appointment.create({ listingId, renterId, landlordId, time: new Date(Date.now() - 3600_000), status: 'completed' });
    await request(app).post(`/api/v1/listings/${listingId}/reviews`).set('Authorization', `Bearer ${renterToken}`).send({ appointmentId: String(appointment._id), rating: 5, comment: 'Tốt' }).expect(201);
    const duplicate = await request(app).post(`/api/v1/listings/${listingId}/reviews`).set('Authorization', `Bearer ${renterToken}`).send({ appointmentId: String(appointment._id), rating: 4, comment: 'Khác' }).expect(409);
    expect(duplicate.body.error.code).toBe('REVIEW_ALREADY_EXISTS');
  });

  it('blocks duplicate and self reports', async () => {
    await request(app).post('/api/v1/reports').set('Authorization', `Bearer ${renterToken}`).send({ targetType: 'listing', targetId: listingId, reason: 'fake', note: 'Kiểm tra' }).expect(201);
    const duplicate = await request(app).post('/api/v1/reports').set('Authorization', `Bearer ${renterToken}`).send({ targetType: 'listing', targetId: listingId, reason: 'spam' }).expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_REPORTED');
    const self = await request(app).post('/api/v1/reports').set('Authorization', `Bearer ${landlordToken}`).send({ targetType: 'listing', targetId: listingId, reason: 'spam' }).expect(403);
    expect(self.body.error.code).toBe('SELF_REPORT_NOT_ALLOWED');
  });
});
