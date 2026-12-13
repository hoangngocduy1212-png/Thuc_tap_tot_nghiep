import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Bắt email xác thực để lấy token mà không cần SMTP
const sentMails: { to: string; token: string }[] = [];
vi.mock('../../src/utils/mailer', () => ({
  sendVerificationEmail: vi.fn(async (to: string, _name: string, token: string) => {
    sentMails.push({ to, token });
  }),
  sendMail: vi.fn(),
}));

let mongod: MongoMemoryServer;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;

const renter = { email: 'an@example.com', password: 'matkhau123', name: 'Nguyễn An', role: 'renter' };
const lastTokenFor = (email: string) => [...sentMails].reverse().find((m) => m.to === email)!.token;

async function registerAndVerify(body = renter) {
  await request(app).post('/api/v1/auth/register').send(body).expect(201);
  await request(app).post('/api/v1/auth/verify-email').send({ token: lastTokenFor(body.email) }).expect(200);
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongod.getUri('vinrent_test');
  process.env.JWT_SECRET = 'test-secret-test-secret-123';
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  ({ User } = await import('../../src/modules/users/user.model'));
  await User.init(); // dựng chỉ mục duy nhất của email
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  sentMails.length = 0;
});

describe('POST /auth/register', () => {
  it('tạo tài khoản, gửi email xác thực, không lộ passwordHash', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    expect(res.body.data.user).toMatchObject({ email: renter.email, role: 'renter', emailVerified: false });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|emailVerifyTokenHash/);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].token).toMatch(/^[a-f0-9]{64}$/);

    // DB chỉ lưu bản băm của token, mật khẩu đã mã hóa
    const stored = await User.findOne({ email: renter.email }).select('+passwordHash +emailVerifyTokenHash');
    expect(stored!.emailVerifyTokenHash).not.toBe(sentMails[0].token);
    expect(stored!.passwordHash).not.toBe(renter.password);
  });

  it('chuẩn hóa email (chữ hoa, khoảng trắng) và chặn trùng', async () => {
    await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...renter, email: '  AN@Example.com ' })
      .expect(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('không cho tự đăng ký vai trò admin / cskh', async () => {
    for (const role of ['admin', 'cskh']) {
      const res = await request(app).post('/api/v1/auth/register').send({ ...renter, role }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('chủ trọ bắt buộc có số điện thoại hợp lệ', async () => {
    const landlord = { ...renter, email: 'chu@example.com', role: 'landlord' };
    await request(app).post('/api/v1/auth/register').send(landlord).expect(400);
    await request(app).post('/api/v1/auth/register').send({ ...landlord, phone: '123' }).expect(400);
    await request(app).post('/api/v1/auth/register').send({ ...landlord, phone: '0901 234 567' }).expect(201);
  });

  it('từ chối mật khẩu yếu', async () => {
    await request(app).post('/api/v1/auth/register').send({ ...renter, password: 'abc' }).expect(400);
    await request(app).post('/api/v1/auth/register').send({ ...renter, password: 'chicochuthoi' }).expect(400);
  });
});

describe('xác thực email', () => {
  it('không cho đăng nhập khi chưa xác thực', async () => {
    await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: renter.email, password: renter.password })
      .expect(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('xác thực đúng token, bấm lại vẫn thành công, token sai bị từ chối', async () => {
    await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    const token = lastTokenFor(renter.email);
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
    await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
    const bad = await request(app).post('/api/v1/auth/verify-email').send({ token: 'a'.repeat(64) }).expect(400);
    expect(bad.body.error.code).toBe('INVALID_TOKEN');
  });

  it('token hết hạn trả TOKEN_EXPIRED, gửi lại sẽ cấp token mới', async () => {
    await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    const oldToken = lastTokenFor(renter.email);
    await User.updateOne({ email: renter.email }, { emailVerifyExpiresAt: new Date(Date.now() - 1000) });
    const expired = await request(app).post('/api/v1/auth/verify-email').send({ token: oldToken }).expect(400);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');

    await request(app).post('/api/v1/auth/resend-verification').send({ email: renter.email }).expect(200);
    const newToken = lastTokenFor(renter.email);
    expect(newToken).not.toBe(oldToken);
    await request(app).post('/api/v1/auth/verify-email').send({ token: newToken }).expect(200);
    // token cũ không còn dùng được
    await request(app).post('/api/v1/auth/verify-email').send({ token: oldToken }).expect(400);
  });

  it('resend với email lạ vẫn trả 200 và không gửi mail', async () => {
    await request(app).post('/api/v1/auth/resend-verification').send({ email: 'khong-co@example.com' }).expect(200);
    expect(sentMails).toHaveLength(0);
  });
});

describe('POST /auth/login và GET /auth/me', () => {
  it('đăng nhập thành công rồi gọi /me bằng token', async () => {
    await registerAndVerify();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'AN@example.com', password: renter.password })
      .expect(200);
    expect(login.body.data.token).toBeTruthy();
    expect(login.body.data.user.emailVerified).toBe(true);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.data.token}`)
      .expect(200);
    expect(me.body.data.user.email).toBe(renter.email);
  });

  it('sai mật khẩu và email không tồn tại cùng trả INVALID_CREDENTIALS', async () => {
    await registerAndVerify();
    const wrongPw = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: 'saimatkhau1' }).expect(401);
    const noUser = await request(app).post('/api/v1/auth/login').send({ email: 'la@example.com', password: 'saimatkhau1' }).expect(401);
    expect(wrongPw.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(noUser.body).toEqual(wrongPw.body);
  });

  it('/me không có token hoặc token rác bị từ chối', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer rac.rac.rac').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('tài khoản bị khóa: không đăng nhập được và JWT cũ cũng bị từ chối ngay', async () => {
    await registerAndVerify();
    const login = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(200);
    const token = login.body.data.token;

    await User.updateOne({ email: renter.email }, { status: 'locked' });

    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(403);
    expect(me.body.error.code).toBe('ACCOUNT_LOCKED');
    const again = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(403);
    expect(again.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('vai trò lấy từ DB: đổi vai trò thì JWT cũ không giữ quyền cũ', async () => {
    await registerAndVerify();
    const login = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(200);
    await User.updateOne({ email: renter.email }, { role: 'landlord' });
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.data.token}`).expect(200);
    expect(me.body.data.user.role).toBe('landlord');
  });
});

describe('khác', () => {
  it('đường dẫn lạ trả 404 theo định dạng chung, JSON hỏng trả 400', async () => {
    const nf = await request(app).get('/api/v1/khong-co').expect(404);
    expect(nf.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
    const bad = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{oops').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});
