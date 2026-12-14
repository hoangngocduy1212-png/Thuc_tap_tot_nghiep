import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ADMIN_ROLE, ACTIVE_USER_STATUS, LANDLORD_ROLE, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { AREA_LEVEL, AREA_TYPE, AMENITY_SOURCE, LISTING_STATUS, LOCK_REASON, ROOM_STATUS } from '../../src/constants/statuses';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let Area: typeof import('../../src/modules/areas/area.model').Area;
let Listing: typeof import('../../src/modules/listings/listing.model').Listing;
let Amenity: typeof import('../../src/modules/amenities/amenity.model').Amenity;
let AmenityType: typeof import('../../src/modules/amenities/amenityType.model').AmenityType;
let Notification: typeof import('../../src/modules/notifications/notification.model').Notification;
let AuditLog: typeof import('../../src/modules/audit/auditLog.model').AuditLog;
let ViewHistory: typeof import('../../src/modules/history/viewHistory.model').ViewHistory;
let SearchLog: typeof import('../../src/modules/search/searchLog.model').SearchLog;
let seedListings: typeof import('../../scripts/seedListings').seedListings;

const TEST_SECRET = 'vinrent-test-secret-for-listings';
let adminId: string;
let landlordAId: string;
let landlordBId: string;
let renterId: string;
let adminToken: string;
let landlordAToken: string;
let landlordBToken: string;
let renterToken: string;
let areaId: string;
let marketTypeId: string;

const coordinates: [number, number] = [106.7, 10.7];

function tokenFor(id: string, role: string) {
  return jwt.sign({ role }, TEST_SECRET, { subject: id, expiresIn: '1h' });
}

function listingBody(ownerId: string, overrides: Record<string, unknown> = {}) {
  return {
    title: 'Phòng trọ test',
    description: 'Mô tả phòng trọ kiểm thử',
    price: 2_000_000,
    area: 20,
    address: '12 Đường Mẫu, Phường Thử Nghiệm',
    areaId,
    location: { type: 'Point', coordinates },
    images: [{ url: 'https://images.example.test/room.jpg', publicId: `vinrent/listings/${ownerId}/room-1` }],
    features: ['loft', 'aircon'],
    ...overrides,
  };
}

async function createDraft(ownerToken: string, ownerId: string, overrides: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/v1/landlord/listings')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send(listingBody(ownerId, overrides))
    .expect(201);
  return response.body.data.listing._id as string;
}

async function submitAndApprove(ownerToken: string, listingId: string) {
  await request(app).post(`/api/v1/landlord/listings/${listingId}/submit`).set('Authorization', `Bearer ${ownerToken}`).expect(200);
  await request(app).post(`/api/v1/admin/listings/${listingId}/approve`).set('Authorization', `Bearer ${adminToken}`).expect(200);
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_listings_test';
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
  process.env.CLOUDINARY_API_KEY = 'test-api-key';
  process.env.CLOUDINARY_API_SECRET = 'test-api-secret';
  process.env.LLM_PROVIDER = 'openai';
  process.env.LLM_API_KEY = 'test-provider-key';
  process.env.LLM_MODEL = 'gpt-6-luna';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_listings_test');
  await mongoose.connect(process.env.MONGODB_URI);

  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ Area } = await import('../../src/modules/areas/area.model'));
  ({ Listing } = await import('../../src/modules/listings/listing.model'));
  ({ Amenity } = await import('../../src/modules/amenities/amenity.model'));
  ({ AmenityType } = await import('../../src/modules/amenities/amenityType.model'));
  ({ Notification } = await import('../../src/modules/notifications/notification.model'));
  ({ AuditLog } = await import('../../src/modules/audit/auditLog.model'));
  ({ ViewHistory } = await import('../../src/modules/history/viewHistory.model'));
  ({ SearchLog } = await import('../../src/modules/search/searchLog.model'));
  ({ seedListings } = await import('../../scripts/seedListings'));

  await Promise.all([
    User.init(), Area.init(), Listing.init(), Amenity.init(), AmenityType.init(),
    Notification.init(), AuditLog.init(), ViewHistory.init(), SearchLog.init(),
  ]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}), Area.deleteMany({}), Listing.deleteMany({}), Amenity.deleteMany({}),
    AmenityType.deleteMany({}), Notification.deleteMany({}), AuditLog.deleteMany({}), ViewHistory.deleteMany({}), SearchLog.deleteMany({}),
  ]);
  const passwordHash = await bcrypt.hash('listing-test-password-123', 10);
  const [admin, landlordA, landlordB, renter, area, marketType] = await Promise.all([
    User.create({ email: 'admin-listing@example.test', passwordHash, name: 'Admin', role: ADMIN_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'landlord-a@example.test', passwordHash, name: 'Landlord A', phone: '0901234567', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'landlord-b@example.test', passwordHash, name: 'Landlord B', phone: '0907654321', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS, emailVerified: true }),
    User.create({ email: 'renter-listing@example.test', passwordHash, name: 'Renter', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS, emailVerified: true }),
    Area.create({ name: 'Phường Thử Nghiệm', level: AREA_LEVEL[1], type: AREA_TYPE[1], hidden: false }),
    AmenityType.create({ code: 'market', name: 'Chợ', hidden: false }),
  ]);
  adminId = String(admin._id);
  landlordAId = String(landlordA._id);
  landlordBId = String(landlordB._id);
  renterId = String(renter._id);
  areaId = String(area._id);
  marketTypeId = String(marketType._id);
  adminToken = tokenFor(adminId, ADMIN_ROLE);
  landlordAToken = tokenFor(landlordAId, LANDLORD_ROLE);
  landlordBToken = tokenFor(landlordBId, LANDLORD_ROLE);
  renterToken = tokenFor(renterId, SELF_REGISTER_ROLES[0]);
  await Amenity.create({
    typeId: marketType._id,
    source: AMENITY_SOURCE[0],
    osmId: 'node/test-market',
    name: 'Chợ kiểm thử',
    location: { type: 'Point', coordinates: [106.7005, 10.7] },
  });
});

describe('listing workflow', () => {
  it('uses structured AI criteria safely, returns ranked reasons, and writes one search log', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    await submitAndApprove(landlordAToken, listingId);
    const query = 'Phường Thử Nghiệm dưới 3 triệu gần chợ có gác';
    const output = {
      areaText: 'Phường Thử Nghiệm', minPrice: null, maxPrice: 3_000_000,
      amenities: ['market', '{"$where":{"$ne":null}}'], features: ['loft', 'unknown_feature'],
      $where: { $ne: null },
    };
    const fakeFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(
      JSON.stringify({ output_text: JSON.stringify(output) }), { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fakeFetch);
    const response = await request(app).post('/api/v1/search/ai').send({ query }).expect(200);
    expect(response.body.data.mode).toBe('ai');
    expect(response.body.data.criteria).toMatchObject({ areaIds: [areaId], amenities: ['market'], features: ['loft'] });
    expect(response.body.data.results[0].listing._id).toBe(listingId);
    expect(response.body.data.results[0].reason).toContain('giá');
    expect(fakeFetch).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fakeFetch.mock.calls[0][1]?.body));
    expect(sent.input[1].content).toBe(query);
    expect(sent.input[0].content).not.toContain(query);
    expect(await SearchLog.countDocuments({})).toBe(1);
    expect(await SearchLog.findOne({ query })).toMatchObject({ usedAI: true, fallback: false, resultCount: 1 });
  });

  it('returns clarify and fallback as HTTP 200 and logs exactly once for each', async () => {
    const noAreaFetch = vi.fn(async () => new Response(JSON.stringify({ output_text: JSON.stringify({
      areaText: null, minPrice: null, maxPrice: null, amenities: [], features: [],
    }) }), { status: 200 }));
    vi.stubGlobal('fetch', noAreaFetch);
    const clarify = await request(app).post('/api/v1/search/ai').send({ query: 'tìm phòng trọ' }).expect(200);
    expect(clarify.body.data).toMatchObject({ mode: 'clarify' });
    expect(await SearchLog.countDocuments({})).toBe(1);

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ output_text: 'not JSON' }), { status: 200 })));
    const fallback = await request(app).post('/api/v1/search/ai').send({ query: 'Phường Thử Nghiệm dưới 3tr gần chợ có gác' }).expect(200);
    expect(fallback.body.data).toMatchObject({ mode: 'fallback', message: 'AI tạm thời không khả dụng' });
    expect(await SearchLog.countDocuments({})).toBe(2);
    expect(await SearchLog.countDocuments({ fallback: true })).toBe(1);
  });

  it('serves the public feature catalog and rejects unknown feature codes', async () => {
    const catalog = await request(app).get('/api/v1/features').expect(200);
    expect(catalog.body.data.map((feature: { code: string }) => feature.code)).toContain('loft');
    const invalid = await request(app)
      .post('/api/v1/landlord/listings')
      .set('Authorization', `Bearer ${landlordAToken}`)
      .send(listingBody(landlordAId, { features: ['unknown_feature'] }))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates a draft, submits, approves, calculates nearby, and exposes it in public search', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    expect((await Listing.findById(listingId))?.status).toBe(LISTING_STATUS[0]);

    const submitted = await request(app)
      .post(`/api/v1/landlord/listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${landlordAToken}`)
      .expect(200);
    expect(submitted.body.data.listing.status).toBe(LISTING_STATUS[1]);
    expect(await Notification.countDocuments({ userId: adminId, type: 'listing_submitted' })).toBe(1);

    await request(app).post(`/api/v1/admin/listings/${listingId}/approve`).set('Authorization', `Bearer ${adminToken}`).expect(200);
    const saved = await Listing.findById(listingId).lean();
    expect(saved?.status).toBe(LISTING_STATUS[2]);
    const nearby = saved?.nearby as unknown as Map<string, number> | Record<string, number>;
    expect(nearby instanceof Map ? nearby.get('market') : nearby.market).toBeLessThan(2_000);

    const response = await request(app)
      .get('/api/v1/listings')
      .query({ features: 'loft,aircon', amenities: 'market', areaId })
      .expect(200);
    expect(response.body.data.listings.map((item: { _id: string }) => item._id)).toContain(listingId);
    expect(await Notification.countDocuments({ userId: landlordAId, type: 'listing_approved' })).toBe(1);

    const explain = await Listing.find({ status: LISTING_STATUS[2], roomStatus: ROOM_STATUS[0], deletedAt: null })
      .hint('status_1_roomStatus_1_deletedAt_1_createdAt_-1')
      .explain('queryPlanner');
    const plan = JSON.stringify(explain.queryPlanner.winningPlan);
    expect(plan).toContain('IXSCAN');
    expect(plan).not.toContain('COLLSCAN');
  });

  it('enforces landlord role and conceals another landlord listing with 404', async () => {
    const listingId = await createDraft(landlordBToken, landlordBId);
    await request(app).get('/api/v1/landlord/listings').set('Authorization', `Bearer ${renterToken}`).expect(403);
    await request(app).post('/api/v1/landlord/listings').set('Authorization', `Bearer ${renterToken}`).send({}).expect(403);
    const response = await request(app)
      .patch(`/api/v1/landlord/listings/${listingId}`)
      .set('Authorization', `Bearer ${landlordAToken}`)
      .send({ title: 'Không được sửa' })
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('keeps approved content until revision approval and preserves it when a revision is rejected', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    await submitAndApprove(landlordAToken, listingId);

    await request(app)
      .patch(`/api/v1/landlord/listings/${listingId}`)
      .set('Authorization', `Bearer ${landlordAToken}`)
      .send({ price: 2_500_000 })
      .expect(200);
    const beforeDecision = await request(app).get(`/api/v1/listings/${listingId}`).expect(200);
    expect(beforeDecision.body.data.listing.price).toBe(2_000_000);

    await request(app)
      .post(`/api/v1/admin/listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Giá cần xác minh' })
      .expect(200);
    const afterReject = await request(app).get(`/api/v1/listings/${listingId}`).expect(200);
    expect(afterReject.body.data.listing.price).toBe(2_000_000);
    expect((await Listing.findById(listingId))?.pendingRevision).toBeUndefined();
    expect(await Notification.countDocuments({ userId: landlordAId, type: 'listing_revision_rejected' })).toBe(1);
  });

  it('applies an approved revision while preserving unchanged images', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    await submitAndApprove(landlordAToken, listingId);
    await request(app).patch(`/api/v1/landlord/listings/${listingId}`).set('Authorization', `Bearer ${landlordAToken}`).send({ price: 2_600_000 }).expect(200);
    const approved = await request(app).post(`/api/v1/admin/listings/${listingId}/approve`).set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(approved.body.data.listing.price).toBe(2_600_000);
    expect(approved.body.data.listing.images).toHaveLength(1);
    expect(approved.body.data.listing.pendingRevision).toBeUndefined();
  });

  it('returns field-specific details for missing images, outside coordinates, and unknown areas', async () => {
    const cases = [
      { overrides: { images: [] }, path: 'images' },
      { overrides: { location: { type: 'Point', coordinates: [105, 10.7] } }, path: 'location' },
      { overrides: { areaId: new mongoose.Types.ObjectId().toString() }, path: 'areaId', code: 'AREA_NOT_IN_CATALOG' },
    ];
    for (const testCase of cases) {
      const listingId = await createDraft(landlordAToken, landlordAId, testCase.overrides);
      const response = await request(app)
        .post(`/api/v1/landlord/listings/${listingId}/submit`)
        .set('Authorization', `Bearer ${landlordAToken}`)
        .expect(400);
      expect(response.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: testCase.path })]));
      if (testCase.code) expect(response.body.error.code).toBe(testCase.code);
    }
  });

  it('requires owned upload folders and returns no owner contact data anonymously', async () => {
    const badImage = await request(app)
      .post('/api/v1/landlord/listings')
      .set('Authorization', `Bearer ${landlordAToken}`)
      .send(listingBody(landlordBId))
      .expect(400);
    expect(badImage.body.error.code).toBe('VALIDATION_ERROR');

    const listingId = await createDraft(landlordAToken, landlordAId);
    await submitAndApprove(landlordAToken, listingId);
    const anonymous = await request(app).get(`/api/v1/listings/${listingId}`).expect(200);
    expect(anonymous.body.data.listing.owner.phone).toBeUndefined();
    expect(JSON.stringify(anonymous.body)).not.toMatch(/email|passwordHash/);

    const authenticated = await request(app).get(`/api/v1/listings/${listingId}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
    expect(authenticated.body.data.listing.owner.phone).toBe('0901234567');
    expect(await ViewHistory.countDocuments({ userId: renterId, listingId })).toBe(1);
  });

  it('hides draft, rejected, hidden, locked, and soft-deleted listings from public routes', async () => {
    const statuses = [LISTING_STATUS[0], LISTING_STATUS[1], LISTING_STATUS[3], LISTING_STATUS[4], LISTING_STATUS[5]];
    const listings = await Listing.create(statuses.map((status, index) => ({
      ...listingBody(landlordAId),
      ownerId: landlordAId,
      status,
      ...(index === statuses.length - 1 ? { deletedAt: new Date() } : {}),
    })));
    const response = await request(app).get('/api/v1/listings').expect(200);
    expect(response.body.data.listings).toHaveLength(0);
    for (const listing of listings) {
      await request(app).get(`/api/v1/listings/${listing._id}`).expect(404);
    }
  });

  it('rejects invalid status transitions with 422', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    const response = await request(app)
      .post(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(422);
    expect(response.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });

  it('supports hide/show, admin lock/unlock, and soft deletion transitions', async () => {
    const listingId = await createDraft(landlordAToken, landlordAId);
    await submitAndApprove(landlordAToken, listingId);

    await request(app).post(`/api/v1/landlord/listings/${listingId}/hide`).set('Authorization', `Bearer ${landlordAToken}`).expect(200);
    await request(app).get(`/api/v1/listings/${listingId}`).expect(404);
    await request(app).post(`/api/v1/landlord/listings/${listingId}/show`).set('Authorization', `Bearer ${landlordAToken}`).expect(200);

    await request(app)
      .post(`/api/v1/admin/listings/${listingId}/lock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Vi phạm nội dung' })
      .expect(200);
    expect((await Listing.findById(listingId))?.lockReason).toBe(LOCK_REASON[0]);
    await request(app).get(`/api/v1/listings/${listingId}`).expect(404);
    await request(app).post(`/api/v1/admin/listings/${listingId}/unlock`).set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect((await Listing.findById(listingId))?.status).toBe(LISTING_STATUS[4]);

    await request(app).post(`/api/v1/landlord/listings/${listingId}/show`).set('Authorization', `Bearer ${landlordAToken}`).expect(200);
    await request(app).delete(`/api/v1/landlord/listings/${listingId}`).set('Authorization', `Bearer ${landlordAToken}`).expect(200);
    await request(app).get(`/api/v1/listings/${listingId}`).expect(404);
    expect(await AuditLog.countDocuments({ targetId: listingId, action: { $in: ['lock_listing', 'unlock_listing'] } })).toBe(2);
  });
});

describe('Cloudinary upload endpoints', () => {
  it('signs the current user folder and only deletes assets in either owned folder', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ result: 'ok' }) });
    vi.stubGlobal('fetch', fetchMock);

    const signature = await request(app)
      .get('/api/v1/uploads/signature')
      .query({ type: 'listings' })
      .set('Authorization', `Bearer ${landlordAToken}`)
      .expect(200);
    expect(signature.body.data).toMatchObject({ cloudName: 'test-cloud', apiKey: 'test-api-key', folder: `vinrent/listings/${landlordAId}` });
    expect(JSON.stringify(signature.body)).not.toContain('test-api-secret');

    await request(app)
      .delete(`/api/v1/uploads/${encodeURIComponent(`vinrent/listings/${landlordAId}/orphan`)}`)
      .set('Authorization', `Bearer ${landlordAToken}`)
      .expect(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const forbidden = await request(app)
      .delete(`/api/v1/uploads/${encodeURIComponent(`vinrent/listings/${landlordBId}/asset`)}`)
      .set('Authorization', `Bearer ${landlordAToken}`)
      .expect(403);
    expect(forbidden.body.error.code).toBe('NOT_OWNER');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('demo listing seed', () => {
  it('upserts 200 demo listings and purges only those listings on request', async () => {
    expect(await seedListings()).toEqual({ upserted: 200, purged: 0 });
    expect(await seedListings()).toEqual({ upserted: 200, purged: 0 });
    const demoOwner = await User.findOne({ email: 'vinrent-demo-landlord@vinrent.local' });
    expect(demoOwner).not.toBeNull();
    expect(await Listing.countDocuments({ ownerId: demoOwner!._id, title: /^\[DEMO\]/ })).toBe(200);
    expect(await seedListings(true)).toEqual({ upserted: 0, purged: 200 });
    expect(await Listing.countDocuments({ ownerId: demoOwner!._id, title: /^\[DEMO\]/ })).toBe(0);
  }, 60_000);
});