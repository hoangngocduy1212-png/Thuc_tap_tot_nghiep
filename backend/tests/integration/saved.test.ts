import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ACTIVE_USER_STATUS, LANDLORD_ROLE, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { LISTING_STATUS, ROOM_STATUS } from '../../src/constants/statuses';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let Listing: typeof import('../../src/modules/listings/listing.model').Listing;
let SavedListing: typeof import('../../src/modules/saved/savedListing.model').SavedListing;
let landlordId: string;
let renterToken: string;
let landlordToken: string;
let availableListingId: string;
let unavailableListingId: string;

const TEST_SECRET = 'vinrent-test-secret-for-saved-listings';

function tokenFor(id: string, role: string) {
  return jwt.sign({ role }, TEST_SECRET, { subject: id, expiresIn: '1h' });
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_saved_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_saved_test');
  await mongoose.connect(process.env.MONGODB_URI);

  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ Listing } = await import('../../src/modules/listings/listing.model'));
  ({ SavedListing } = await import('../../src/modules/saved/savedListing.model'));
  await Promise.all([User.init(), Listing.init(), SavedListing.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Listing.deleteMany({}), SavedListing.deleteMany({})]);
  const passwordHash = await bcrypt.hash('saved-test-password-123', 10);
  const [landlord, renter] = await Promise.all([
    User.create({ email: 'landlord-saved@example.test', passwordHash, name: 'Chủ trọ', phone: '0901234567', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'renter-saved@example.test', passwordHash, name: 'Người thuê', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS, emailVerified: true }),
  ]);
  landlordId = String(landlord._id);
  renterToken = tokenFor(String(renter._id), SELF_REGISTER_ROLES[0]);
  landlordToken = tokenFor(landlordId, LANDLORD_ROLE);
  const [available, unavailable] = await Promise.all([
    Listing.create({ ownerId: landlord._id, title: 'Phòng còn trống', price: 2_500_000, area: 22, address: 'Thủ Đức', status: LISTING_STATUS[2], roomStatus: ROOM_STATUS[0] }),
    Listing.create({ ownerId: landlord._id, title: 'Phòng đã đầy', price: 2_000_000, area: 18, address: 'Thủ Đức', status: LISTING_STATUS[2], roomStatus: ROOM_STATUS[1] }),
  ]);
  availableListingId = String(available._id);
  unavailableListingId = String(unavailable._id);
});

describe('saved listings API', () => {
  it('requires an authenticated renter', async () => {
    await request(app).get('/api/v1/me/saved').expect(401);
    const forbidden = await request(app).get('/api/v1/me/saved').set('Authorization', `Bearer ${landlordToken}`).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');
  });

  it('saves idempotently and returns currently available public listings', async () => {
    const first = await request(app).put(`/api/v1/me/saved/${availableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(first.body.data.saved).toBe(true);
    await request(app).put(`/api/v1/me/saved/${availableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(await SavedListing.countDocuments({})).toBe(1);

    const saved = await request(app).get('/api/v1/me/saved').set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(saved.body.data.listings).toHaveLength(1);
    expect(saved.body.data.listings[0]).toMatchObject({ _id: availableListingId, title: 'Phòng còn trống' });
  });

  it('rejects unavailable listings and validates IDs', async () => {
    const unavailable = await request(app).put(`/api/v1/me/saved/${unavailableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(422);
    expect(unavailable.body.error.code).toBe('LISTING_NOT_AVAILABLE');
    const invalid = await request(app).put('/api/v1/me/saved/not-an-id').set('Authorization', `Bearer ${renterToken}`).expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('removes a saved listing idempotently', async () => {
    await request(app).put(`/api/v1/me/saved/${availableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    await request(app).delete(`/api/v1/me/saved/${availableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    await request(app).delete(`/api/v1/me/saved/${availableListingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(await SavedListing.countDocuments({})).toBe(0);
  });
});