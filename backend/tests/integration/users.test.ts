import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Role, UserStatus } from '../../src/constants/roles';

let mongod: MongoMemoryReplSet;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;
let AuditLog: typeof import('../../src/modules/audit/auditLog.model').AuditLog;

const DEFAULT_PASSWORD = 'Matkhau123';

async function createUser(
  email: string,
  role: Role,
  options: { password?: string; status?: UserStatus; name?: string; phone?: string } = {},
) {
  const password = options.password ?? DEFAULT_PASSWORD;
  return User.create({
    email,
    passwordHash: await bcrypt.hash(password, 10),
    name: options.name ?? email.split('@')[0],
    phone: options.phone,
    role,
    status: options.status ?? 'active',
    emailVerified: true,
  });
}

async function login(email: string, password = DEFAULT_PASSWORD): Promise<string> {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
  return response.body.data.token as string;
}

function authorization(token: string) {
  return { Authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-secret-test-secret-123';
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = mongod.getUri('vinrent_users_test');
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  ({ AuditLog } = await import('../../src/modules/audit/auditLog.model'));
  await Promise.all([User.init(), AuditLog.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), AuditLog.deleteMany({})]);
});

describe('quản trị tài khoản', () => {
  it('chặn renter khỏi /admin/users và admin truy vấn được với phân trang', async () => {
    await createUser('renter@example.com', 'renter');
    await createUser('admin@example.com', 'admin');
    const renterToken = await login('renter@example.com');
    const adminToken = await login('admin@example.com');

    const forbidden = await request(app)
      .get('/api/v1/admin/users')
      .set(authorization(renterToken))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN_ROLE');

    const response = await request(app)
      .get('/api/v1/admin/users?q=admin&role=admin&page=1&limit=5')
      .set(authorization(adminToken))
      .expect(200);
    expect(response.body.data.users).toHaveLength(1);
    expect(response.body.meta).toMatchObject({ page: 1, limit: 5, total: 1 });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|emailVerifyTokenHash/);
  });

  it('tạo user cskh xác thực sẵn, audit trong transaction và không lộ hash', async () => {
    await createUser('admin@example.com', 'admin');
    const token = await login('admin@example.com');

    const response = await request(app)
      .post('/api/v1/admin/users')
      .set(authorization(token))
      .send({ email: 'support@example.com', password: 'Support123', name: 'CSKH', role: 'cskh' })
      .expect(201);

    expect(response.body.data.user).toMatchObject({
      email: 'support@example.com',
      role: 'cskh',
      status: 'active',
      emailVerified: true,
    });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|emailVerifyTokenHash/);
    const stored = await User.findOne({ email: 'support@example.com' }).select('+passwordHash +emailVerifyTokenHash');
    expect(stored?.passwordHash).not.toBe('Support123');
    expect(stored?.emailVerifyTokenHash).toBeUndefined();

    const audit = await AuditLog.findOne({ action: 'create_user', targetId: stored?._id });
    expect(audit?.detail).toMatchObject({
      reason: expect.any(String),
      before: null,
      after: { email: 'support@example.com', role: 'cskh', status: 'active', emailVerified: true },
    });

    const duplicate = await request(app)
      .post('/api/v1/admin/users')
      .set(authorization(token))
      .send({ email: 'support@example.com', password: 'Support123', name: 'CSKH', role: 'cskh' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('từ chối tự khóa và tự hạ quyền admin cuối cùng', async () => {
    const admin = await createUser('admin@example.com', 'admin');
    const token = await login('admin@example.com');

    const demotion = await request(app)
      .patch(`/api/v1/admin/users/${admin.id}/role`)
      .set(authorization(token))
      .send({ role: 'renter' })
      .expect(403);
    expect(demotion.body.error.code).toBe('FORBIDDEN_ROLE');

    const lock = await request(app)
      .post(`/api/v1/admin/users/${admin.id}/lock`)
      .set(authorization(token))
      .send({ reason: 'Yêu cầu thử nghiệm' })
      .expect(403);
    expect(lock.body.error.code).toBe('FORBIDDEN_ROLE');
    expect(await User.countDocuments({ role: 'admin', status: 'active' })).toBe(1);
  });

  it('tuần tự hóa hai yêu cầu đổi vai trò để không thể đồng thời hạ hết admin', async () => {
    await createUser('admin-a@example.com', 'admin');
    await createUser('admin-b@example.com', 'admin');
    const tokenA = await login('admin-a@example.com');
    const tokenB = await login('admin-b@example.com');
    const adminA = await User.findOne({ email: 'admin-a@example.com' });
    const adminB = await User.findOne({ email: 'admin-b@example.com' });

    const [responseA, responseB] = await Promise.all([
      request(app)
        .patch(`/api/v1/admin/users/${adminB!.id}/role`)
        .set(authorization(tokenA))
        .send({ role: 'renter' }),
      request(app)
        .patch(`/api/v1/admin/users/${adminA!.id}/role`)
        .set(authorization(tokenB))
        .send({ role: 'renter' }),
    ]);

    expect([responseA.status, responseB.status].sort()).toEqual([200, 403]);
    expect(await User.countDocuments({ role: 'admin', status: 'active' })).toBe(1);
  });

  it('khóa user, từ chối JWT cũ ở request kế tiếp và ghi audit trước/sau', async () => {
    await createUser('admin@example.com', 'admin');
    const target = await createUser('renter@example.com', 'renter');
    const adminToken = await login('admin@example.com');
    const oldToken = await login('renter@example.com');

    await request(app)
      .post(`/api/v1/admin/users/${target.id}/lock`)
      .set(authorization(adminToken))
      .send({ reason: 'Tài khoản cần rà soát' })
      .expect(200);

    const nextRequest = await request(app)
      .get('/api/v1/auth/me')
      .set(authorization(oldToken))
      .expect(403);
    expect(nextRequest.body.error.code).toBe('ACCOUNT_LOCKED');
    const audit = await AuditLog.findOne({ action: 'lock_user', targetId: target._id });
    expect(audit?.detail).toMatchObject({
      reason: 'Tài khoản cần rà soát',
      before: { status: 'active' },
      after: { status: 'locked' },
    });
  });

  it('mở khóa user và ghi audit', async () => {
    await createUser('admin@example.com', 'admin');
    const target = await createUser('locked@example.com', 'renter', { status: 'locked' });
    const adminToken = await login('admin@example.com');

    const response = await request(app)
      .post(`/api/v1/admin/users/${target.id}/unlock`)
      .set(authorization(adminToken))
      .expect(200);
    expect(response.body.data.user.status).toBe('active');
    const audit = await AuditLog.findOne({ action: 'unlock_user', targetId: target._id });
    expect(audit?.detail).toMatchObject({
      reason: expect.any(String),
      before: { status: 'locked' },
      after: { status: 'active' },
    });
  });
});

describe('tài khoản của tôi', () => {
  it('cập nhật hồ sơ, cho renter xóa phone nhưng không cho landlord xóa phone', async () => {
    await createUser('renter@example.com', 'renter');
    await createUser('landlord@example.com', 'landlord', { phone: '0901234567' });
    const renterToken = await login('renter@example.com');
    const landlordToken = await login('landlord@example.com');

    const updated = await request(app)
      .patch('/api/v1/users/me')
      .set(authorization(renterToken))
      .send({ name: 'Người thuê mới', phone: '0901 234 567' })
      .expect(200);
    expect(updated.body.data.user).toMatchObject({ name: 'Người thuê mới', phone: '0901234567' });
    await request(app)
      .patch('/api/v1/users/me')
      .set(authorization(renterToken))
      .send({ phone: null })
      .expect(200);

    const landlordUpdate = await request(app)
      .patch('/api/v1/users/me')
      .set(authorization(landlordToken))
      .send({ phone: null })
      .expect(400);
    expect(landlordUpdate.body.error.code).toBe('VALIDATION_ERROR');
    await request(app)
      .patch('/api/v1/users/me')
      .set(authorization(landlordToken))
      .send({ name: 'Chủ trọ mới' })
      .expect(200);
  });

  it('đổi mật khẩu yêu cầu oldPassword đúng và mật khẩu mới khác mật khẩu cũ', async () => {
    await createUser('renter@example.com', 'renter');
    const token = await login('renter@example.com');

    const wrongPassword = await request(app)
      .post('/api/v1/users/me/change-password')
      .set(authorization(token))
      .send({ oldPassword: 'SaiMatkhau123', newPassword: 'MatkhauMoi123' })
      .expect(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    const samePassword = await request(app)
      .post('/api/v1/users/me/change-password')
      .set(authorization(token))
      .send({ oldPassword: DEFAULT_PASSWORD, newPassword: DEFAULT_PASSWORD })
      .expect(400);
    expect(samePassword.body.error.code).toBe('VALIDATION_ERROR');

    await request(app)
      .post('/api/v1/users/me/change-password')
      .set(authorization(token))
      .send({ oldPassword: DEFAULT_PASSWORD, newPassword: 'MatkhauMoi123' })
      .expect(200);
    await request(app).post('/api/v1/auth/login').send({ email: 'renter@example.com', password: 'MatkhauMoi123' }).expect(200);
    await request(app).post('/api/v1/auth/login').send({ email: 'renter@example.com', password: DEFAULT_PASSWORD }).expect(401);
  });
});