import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_ROLE, ACTIVE_USER_STATUS, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { AMENITY_SOURCE } from '../../src/constants/statuses';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let Amenity: typeof import('../../src/modules/amenities/amenity.model').Amenity;
let AmenityType: typeof import('../../src/modules/amenities/amenityType.model').AmenityType;
let AuditLog: typeof import('../../src/modules/audit/auditLog.model').AuditLog;
let computeNearby: typeof import('../../src/modules/amenities/amenities.service').computeNearby;
let prepareOsmElements: typeof import('../../scripts/importOsmAmenities').prepareOsmElements;
let upsertOsmAmenities: typeof import('../../scripts/importOsmAmenities').upsertOsmAmenities;
let adminId: string;
let renterToken: string;
let adminToken: string;

const TEST_SECRET = 'vinrent-test-secret-for-amenities';
const BOUNDARY = {
  type: 'Polygon' as const,
  coordinates: [[
    [106.5, 10.5],
    [107.0, 10.5],
    [107.0, 11.0],
    [106.5, 11.0],
    [106.5, 10.5],
  ] as [number, number][]],
};

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_amenities_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_amenities_test');
  await mongoose.connect(process.env.MONGODB_URI);

  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ Amenity } = await import('../../src/modules/amenities/amenity.model'));
  ({ AmenityType } = await import('../../src/modules/amenities/amenityType.model'));
  ({ AuditLog } = await import('../../src/modules/audit/auditLog.model'));
  ({ computeNearby } = await import('../../src/modules/amenities/amenities.service'));
  ({ prepareOsmElements, upsertOsmAmenities } = await import('../../scripts/importOsmAmenities'));

  await Promise.all([User.init(), Amenity.init(), AmenityType.init(), AuditLog.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Amenity.deleteMany({}), AmenityType.deleteMany({}), AuditLog.deleteMany({})]);
  const passwordHash = await bcrypt.hash('amenities-test-password-123', 10);
  const [admin, renter] = await Promise.all([
    User.create({
      email: 'admin-amenities@example.test',
      passwordHash,
      name: 'Amenities Admin',
      role: ADMIN_ROLE,
      status: ACTIVE_USER_STATUS,
      emailVerified: true,
    }),
    User.create({
      email: 'renter-amenities@example.test',
      passwordHash,
      name: 'Amenities Renter',
      role: SELF_REGISTER_ROLES[0],
      status: ACTIVE_USER_STATUS,
      emailVerified: true,
    }),
  ]);
  adminId = String(admin._id);
  renterToken = jwt.sign({ role: SELF_REGISTER_ROLES[0] }, TEST_SECRET, { subject: String(renter._id), expiresIn: '1h' });
  adminToken = jwt.sign({ role: ADMIN_ROLE }, TEST_SECRET, { subject: adminId, expiresIn: '1h' });
});

describe('amenities API', () => {
  it('bảo vệ thao tác admin, ẩn loại/điểm và ghi audit cho từng thao tác', async () => {
    const forbidden = await request(app)
      .post('/api/v1/admin/amenity-types')
      .set('Authorization', `Bearer ${renterToken}`)
      .send({ code: 'clinic', name: 'Phòng khám' })
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');

    const createdType = await request(app)
      .post('/api/v1/admin/amenity-types')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'clinic', name: 'Phòng khám' })
      .expect(201);
    const typeId = createdType.body.data.amenityType.id as string;
    await request(app)
      .patch(`/api/v1/admin/amenity-types/${typeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Phòng khám mới' })
      .expect(200);

    const publicType = await request(app).get('/api/v1/amenity-types').expect(200);
    expect(publicType.body.data).toHaveLength(1);
    expect(publicType.body.data[0].name).toBe('Phòng khám mới');

    await request(app)
      .patch(`/api/v1/admin/amenity-types/${typeId}/hidden`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hidden: true })
      .expect(200);
    expect((await request(app).get('/api/v1/amenity-types').expect(200)).body.data).toHaveLength(0);

    const marketType = await AmenityType.create({ code: 'market', name: 'Chợ' });
    const createdAmenity = await request(app)
      .post('/api/v1/admin/amenities')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        typeId: String(marketType._id),
        name: 'Chợ mẫu',
        location: { type: 'Point', coordinates: [106.7, 10.7] },
      })
      .expect(201);
    const amenityId = createdAmenity.body.data.amenity.id as string;
    expect((await Amenity.findById(amenityId))?.source).toBe(AMENITY_SOURCE[1]);

    const visible = await request(app)
      .get('/api/v1/amenities')
      .query({ typeId: String(marketType._id), bbox: '106.6,10.6,106.8,10.8', limit: 1 })
      .expect(200);
    expect(visible.body.data).toHaveLength(1);
    expect(visible.body.data[0].name).toBe('Chợ mẫu');

    await request(app)
      .patch(`/api/v1/admin/amenities/${amenityId}/hidden`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hidden: true })
      .expect(200);
    expect((await request(app).get('/api/v1/amenities').expect(200)).body.data).toHaveLength(0);
    expect(await AuditLog.countDocuments({ actorId: adminId })).toBe(5);
  });

  it('computeNearby lấy điểm gần nhất trong 2000m và bỏ qua điểm/loại bị ẩn', async () => {
    const [market, school, hospital, hiddenType] = await AmenityType.create([
      { code: 'market', name: 'Chợ' },
      { code: 'school', name: 'Trường học' },
      { code: 'hospital', name: 'Bệnh viện' },
      { code: 'hidden', name: 'Loại đã ẩn', hidden: true },
    ]);
    await Amenity.create([
      { typeId: market._id, source: AMENITY_SOURCE[0], osmId: 'node/1', location: { type: 'Point', coordinates: [106.701, 10.7] } },
      { typeId: market._id, source: AMENITY_SOURCE[0], osmId: 'node/2', hidden: true, location: { type: 'Point', coordinates: [106.7001, 10.7] } },
      { typeId: school._id, source: AMENITY_SOURCE[0], osmId: 'node/3', location: { type: 'Point', coordinates: [106.702, 10.7] } },
      { typeId: hospital._id, source: AMENITY_SOURCE[0], osmId: 'node/4', location: { type: 'Point', coordinates: [106.73, 10.7] } },
      { typeId: hiddenType._id, source: AMENITY_SOURCE[0], osmId: 'node/5', location: { type: 'Point', coordinates: [106.7001, 10.7] } },
    ]);

    const nearby = await computeNearby({ type: 'Point', coordinates: [106.7, 10.7] });
    expect(Object.keys(nearby).sort()).toEqual(['market', 'school']);
    expect(nearby.market).toBeGreaterThan(100);
    expect(nearby.market).toBeLessThan(120);
    expect(nearby.school).toBeGreaterThan(200);
    expect(nearby.school).toBeLessThan(230);
  });
});

describe('OSM import helpers', () => {
  it('lọc điểm ngoài polygon, cho phép thiếu tên và upsert idempotent không bỏ hidden', async () => {
    const type = await AmenityType.create({ code: 'market', name: 'Chợ' });
    const fixture = [
      { type: 'node' as const, id: 7, lat: 10.7, lon: 106.7, tags: {} },
      { type: 'way' as const, id: 8, center: { lat: 10.71, lon: 106.71 }, tags: { name: 'Chợ OSM' } },
      { type: 'relation' as const, id: 9, center: { lat: 11.1, lon: 106.7 }, tags: { name: 'Ngoài ranh' } },
    ];
    const parsed = prepareOsmElements(fixture, BOUNDARY);
    expect(parsed.points.map((point) => point.osmId)).toEqual(['node/7', 'way/8']);
    expect(parsed.points[0].name).toBeNull();
    expect(parsed.outsideBoundary).toEqual(['relation/9']);

    const first = await upsertOsmAmenities(type._id, parsed.points);
    expect(first).toEqual({ added: 2, updated: 0, skipped: 0 });
    await Amenity.updateOne({ osmId: 'node/7' }, { $set: { hidden: true } });

    const second = await upsertOsmAmenities(type._id, parsed.points);
    expect(second).toEqual({ added: 0, updated: 0, skipped: 2 });
    expect(await Amenity.countDocuments({ osmId: { $in: ['node/7', 'way/8'] } })).toBe(2);
    expect((await Amenity.findOne({ osmId: 'node/7' }))?.hidden).toBe(true);

    await Amenity.create({
      typeId: type._id,
      osmId: 'node/10',
      source: AMENITY_SOURCE[1],
      name: 'Điểm do admin ghim',
      location: { type: 'Point', coordinates: [106.7, 10.7] },
    });
    const adminCollision = await upsertOsmAmenities(type._id, [
      { osmId: 'node/10', name: 'Tên OSM', location: { type: 'Point', coordinates: [106.71, 10.71] } },
    ]);
    expect(adminCollision).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect((await Amenity.findOne({ osmId: 'node/10' }))?.name).toBe('Điểm do admin ghim');
  });
});