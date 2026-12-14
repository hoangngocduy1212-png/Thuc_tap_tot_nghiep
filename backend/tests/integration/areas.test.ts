import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ADMIN_ROLE, ACTIVE_USER_STATUS, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { AREA_LEVEL, AREA_TYPE } from '../../src/constants/statuses';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let Area: typeof import('../../src/modules/areas/area.model').Area;
let Listing: typeof import('../../src/modules/listings/listing.model').Listing;
let AuditLog: typeof import('../../src/modules/audit/auditLog.model').AuditLog;
let AmenityType: typeof import('../../src/modules/amenities/amenityType.model').AmenityType;
let seedAreas: typeof import('../../scripts/seedAreas').seedAreas;
let seedAmenityTypes: typeof import('../../scripts/seedAmenityTypes').seedAmenityTypes;
let seedAdmin: typeof import('../../scripts/seedAdmin').seedAdmin;
let resolveAreaQuery: typeof import('../../src/modules/search/ai/areaResolver').resolveAreaQuery;
let adminId: string;
let renterId: string;
let adminToken: string;
let renterToken: string;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'vinrent-test-secret-for-areas';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_areas_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_areas_test');
  await mongoose.connect(process.env.MONGODB_URI);

  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ Area } = await import('../../src/modules/areas/area.model'));
  ({ Listing } = await import('../../src/modules/listings/listing.model'));
  ({ AuditLog } = await import('../../src/modules/audit/auditLog.model'));
  ({ AmenityType } = await import('../../src/modules/amenities/amenityType.model'));
  ({ seedAreas } = await import('../../scripts/seedAreas'));
  ({ seedAmenityTypes } = await import('../../scripts/seedAmenityTypes'));
  ({ seedAdmin } = await import('../../scripts/seedAdmin'));
  ({ resolveAreaQuery } = await import('../../src/modules/search/ai/areaResolver'));

  await Promise.all([User.init(), Area.init(), Listing.init(), AuditLog.init(), AmenityType.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  process.env.ADMIN_EMAIL = '';
  process.env.ADMIN_PASSWORD = '';
  process.env.ADMIN_NAME = '';
  await Promise.all([
    User.deleteMany({}),
    Area.deleteMany({}),
    Listing.deleteMany({}),
    AuditLog.deleteMany({}),
    AmenityType.deleteMany({}),
  ]);
  const passwordHash = await bcrypt.hash('areas-test-password-123', 10);
  const [admin, renter] = await Promise.all([
    User.create({
      email: 'admin-areas@example.test',
      passwordHash,
      name: 'Test Admin',
      role: ADMIN_ROLE,
      status: ACTIVE_USER_STATUS,
      emailVerified: true,
    }),
    User.create({
      email: 'renter-areas@example.test',
      passwordHash,
      name: 'Test Renter',
      role: SELF_REGISTER_ROLES[0],
      status: ACTIVE_USER_STATUS,
      emailVerified: true,
    }),
  ]);
  adminId = String(admin._id);
  renterId = String(renter._id);
  adminToken = jwt.sign({ role: ADMIN_ROLE }, process.env.JWT_SECRET!, { subject: adminId, expiresIn: '1h' });
  renterToken = jwt.sign({ role: SELF_REGISTER_ROLES[0] }, process.env.JWT_SECRET!, { subject: renterId, expiresIn: '1h' });
});

describe('areas seed and public API', () => {
  it('resolves a legacy district to multiple wards but clarifies equal aliases across legacy provinces', async () => {
    await seedAreas();
    const thuDuc = await resolveAreaQuery('Thủ Đức');
    expect(thuDuc.mode).toBe('resolved');
    if (thuDuc.mode === 'resolved') expect(thuDuc.areaIds.length).toBeGreaterThan(1);

    await Area.create([
      { name: 'Phường Alias A', aliases: ['Tên Cũ Trùng'], level: AREA_LEVEL[1], type: AREA_TYPE[1], legacyProvince: 'hcm' },
      { name: 'Phường Alias B', aliases: ['Tên Cũ Trùng'], level: AREA_LEVEL[1], type: AREA_TYPE[1], legacyProvince: 'binhduong' },
    ]);
    const ambiguous = await resolveAreaQuery('Tên Cũ Trùng');
    expect(ambiguous).toMatchObject({ mode: 'clarify' });
    if (ambiguous.mode === 'clarify') expect(ambiguous.options).toHaveLength(2);
    expect(await resolveAreaQuery(null)).toMatchObject({ mode: 'clarify', options: [] });
  });

  it('is idempotent and seeds 169 records with the official distribution', async () => {
    await seedAreas();
    await seedAreas();

    expect(await Area.countDocuments()).toBe(169);
    expect(await Area.distinct('code')).toHaveLength(168);
    const counts = await Area.aggregate([
      { $group: { _id: '$type', count: { $sum: 1 } } },
    ]);
    const byType = Object.fromEntries(counts.map((entry) => [entry._id, entry.count]));
    expect(byType).toMatchObject({
      [AREA_TYPE[0]]: 1,
      [AREA_TYPE[1]]: 113,
      [AREA_TYPE[2]]: 54,
      [AREA_TYPE[3]]: 1,
    });
    expect((await Area.findOne({ level: AREA_LEVEL[0] }))?.name).toBe('Thành phố Hồ Chí Minh');
  }, 30_000);

  it('returns the same matches for accented and unaccented names and resolves old district aliases', async () => {
    await seedAreas();
    const unaccented = await request(app).get('/api/v1/areas').query({ q: 'thu duc', limit: 50 }).expect(200);
    const accented = await request(app).get('/api/v1/areas').query({ q: 'Thủ Đức', limit: 50 }).expect(200);
    expect(unaccented.body.data.map((area: { id: string }) => area.id)).toEqual(
      accented.body.data.map((area: { id: string }) => area.id),
    );

    const resolved = await request(app).get('/api/v1/areas/resolve').query({ q: 'Quận 7' }).expect(200);
    expect(resolved.body.data.map((area: { name: string }) => area.name)).toEqual(
      expect.arrayContaining(['Phường Tân Thuận', 'Phường Phú Thuận', 'Phường Tân Mỹ', 'Phường Tân Hưng']),
    );
  });

  it('upserts amenity types without duplicates', async () => {
    await seedAmenityTypes();
    await AmenityType.updateOne({ code: 'market' }, { $set: { name: 'Tên loại do admin chỉnh', hidden: true } });
    await seedAmenityTypes();
    expect(await AmenityType.countDocuments()).toBe(6);
    const customizedType = await AmenityType.findOne({ code: 'market' });
    expect(customizedType?.name).toBe('Tên loại do admin chỉnh');
    expect(customizedType?.hidden).toBe(true);
  });

  it('creates a hashed admin once and never replaces an existing password', async () => {
    process.env.ADMIN_EMAIL = 'bootstrap-admin@example.test';
    process.env.ADMIN_PASSWORD = 'BootstrapAdmin123';
    process.env.ADMIN_NAME = 'Bootstrap Admin';
    expect(await seedAdmin()).toBe(true);

    const saved = await User.findOne({ email: process.env.ADMIN_EMAIL }).select('+passwordHash');
    const originalHash = saved!.passwordHash;
    expect(saved!.emailVerified).toBe(true);
    expect(saved!.role).toBe(ADMIN_ROLE);
    expect(originalHash).not.toBe(process.env.ADMIN_PASSWORD);
    expect(await bcrypt.compare(process.env.ADMIN_PASSWORD, originalHash)).toBe(true);

    process.env.ADMIN_PASSWORD = 'ChangedAdmin456';
    expect(await seedAdmin()).toBe(false);
    const unchanged = await User.findOne({ email: process.env.ADMIN_EMAIL }).select('+passwordHash');
    expect(unchanged!.passwordHash).toBe(originalHash);
  });

  it('rejects a weak admin password before creating a user', async () => {
    process.env.ADMIN_EMAIL = 'weak-admin@example.test';
    process.env.ADMIN_PASSWORD = 'short1';
    process.env.ADMIN_NAME = 'Weak Admin';
    await expect(seedAdmin()).rejects.toThrow(/at least 10 characters/);
    expect(await User.exists({ email: process.env.ADMIN_EMAIL })).toBeNull();
  });
});

describe('admin area API', () => {
  it('rejects unauthenticated and non-admin writes', async () => {
    const body = { name: 'Phường thử nghiệm', level: AREA_LEVEL[1] };
    const unauthenticated = await request(app).post('/api/v1/admin/areas').send(body).expect(401);
    expect(unauthenticated.body.error.code).toBe('UNAUTHORIZED');

    const forbidden = await request(app)
      .post('/api/v1/admin/areas')
      .set('Authorization', `Bearer ${renterToken}`)
      .send(body)
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');
  });

  it('creates, updates and hides areas with audit entries', async () => {
    await seedAreas();
    const province = await Area.findOne({ level: AREA_LEVEL[0] });
    const created = await request(app)
      .post('/api/v1/admin/areas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Phường thử nghiệm', aliases: ['Phường cũ'], level: AREA_LEVEL[1], parentId: String(province!._id) })
      .expect(201);
    const areaId = created.body.data.area.id as string;
    expect((await Area.findById(areaId))?.searchText).toBe('phuong thu nghiem phuong cu');

    await request(app)
      .patch(`/api/v1/admin/areas/${areaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ aliases: ['Tên cũ'] })
      .expect(200);
    await request(app)
      .patch(`/api/v1/admin/areas/${areaId}/hidden`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hidden: true })
      .expect(200);

    expect(await AuditLog.countDocuments({ actorId: adminId, targetType: 'area' })).toBe(3);
  });

  it('does not hide an area referenced by any listing', async () => {
    await seedAreas();
    const area = await Area.findOne({ level: AREA_LEVEL[1] });
    await Listing.create({ ownerId: renterId, areaId: area!._id });

    const response = await request(app)
      .patch(`/api/v1/admin/areas/${area!._id}/hidden`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ hidden: true })
      .expect(409);

    expect(response.body.error.code).toBe('AREA_IN_USE');
    expect((await Area.findById(area!._id))?.hidden).toBe(false);
    expect(await AuditLog.countDocuments({ targetId: area!._id })).toBe(0);
  });
});