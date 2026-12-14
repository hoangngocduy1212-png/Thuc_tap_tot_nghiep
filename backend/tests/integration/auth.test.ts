import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Bắt email xác thực để lấy token mà không cần SMTP
const sentMails: { to: string; token: string }[] = [];
const sentResetMails: { to: string; token: string }[] = [];
vi.mock('../../src/utils/mailer', () => ({
  sendVerificationEmail: vi.fn(async (to: string, _name: string, token: string) => {
    sentMails.push({ to, token });
  }),
  sendMail: vi.fn(),
  sendPasswordResetEmail: vi.fn(async (to: string, _name: string, token: string) => {
    sentResetMails.push({ to, token });
  }),
}));

let mongod: MongoMemoryServer;
let app: import('express').Express;
let User: typeof import('../../src/modules/users/user.model').User;

const renter = { email: 'an@example.com', password: 'matkhau123', name: 'Nguyễn An', role: 'renter' };
async function registerAccount(body = renter) {
  return request(app).post('/api/v1/auth/register').send(body).expect(201);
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
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  sentMails.length = 0;
  sentResetMails.length = 0;
});

describe('POST /auth/register', () => {
  it('tạo tài khoản đăng nhập được ngay, không gửi email và không lộ passwordHash', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(renter).expect(201);
    expect(res.body.data.user).toMatchObject({ email: renter.email, role: 'renter', emailVerified: true });
    expect(res.body.data.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|emailVerifyTokenHash/);
    expect(sentMails).toHaveLength(0);

    const stored = await User.findOne({ email: renter.email }).select('+passwordHash +emailVerifyTokenHash');
    expect(stored!.emailVerified).toBe(true);
    expect(stored!.emailVerifyTokenHash).toBeUndefined();
    expect(stored!.passwordHash).not.toBe(renter.password);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.data.token}`)
      .expect(200);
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

describe('không cần xác minh email để đăng nhập', () => {
  it('cho phép tài khoản cũ chưa xác minh đăng nhập', async () => {
    const bcrypt = await import('bcryptjs');
    await User.create({
      email: renter.email,
      passwordHash: await bcrypt.hash(renter.password, 10),
      name: renter.name,
      role: renter.role,
      emailVerified: false,
    });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: renter.email, password: renter.password })
      .expect(200);
    expect(login.body.data.user.emailVerified).toBe(false);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.data.token}`).expect(200);
  });
});

describe('quên và đặt lại mật khẩu', () => {
  it('email không tồn tại luôn trả cùng phản hồi chung và không gửi mail', async () => {
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'khong-co@example.com' }).expect(200);
    expect(res.body.data.message).toContain('Nếu email tồn tại');
    expect(sentResetMails).toHaveLength(0);
  });

  it('gửi token reset băm, hạn 30 phút và chỉ dùng được một lần', async () => {
    await registerAccount();
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: renter.email }).expect(200);
    expect(res.body.data.message).toContain('Nếu email tồn tại');
    expect(sentResetMails).toHaveLength(1);
    const token = sentResetMails[0].token;

    const stored = await User.findOne({ email: renter.email }).select('+resetPasswordTokenHash +resetPasswordExpiresAt');
    expect(stored!.resetPasswordTokenHash).not.toBe(token);
    expect(stored!.resetPasswordExpiresAt!.getTime()).toBeGreaterThan(Date.now());

    await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Matkhaumoi123' }).expect(200);
    const again = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Matkhaumoi456' }).expect(400);
    expect(again.body.error.code).toBe('INVALID_TOKEN');

    await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: 'Matkhaumoi123' }).expect(200);
  });

  it('token sai và token hết hạn bị từ chối', async () => {
    await registerAccount();
    const bad = await request(app).post('/api/v1/auth/reset-password').send({ token: 'a'.repeat(64), password: 'Matkhaumoi123' }).expect(400);
    expect(bad.body.error.code).toBe('INVALID_TOKEN');

    await request(app).post('/api/v1/auth/forgot-password').send({ email: renter.email }).expect(200);
    const token = sentResetMails[0].token;
    await User.updateOne({ email: renter.email }, { resetPasswordExpiresAt: new Date(Date.now() - 1000) });
    const expired = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Matkhaumoi123' }).expect(400);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('JWT cấp trước khi đổi mật khẩu bị từ chối', async () => {
    await registerAccount();
    const login = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(200);
    const oldToken = login.body.data.token;

    await request(app).post('/api/v1/auth/forgot-password').send({ email: renter.email }).expect(200);
    const resetToken = sentResetMails[0].token;
    await request(app).post('/api/v1/auth/reset-password').send({ token: resetToken, password: 'Matkhaumoi123' }).expect(200);

    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`).expect(401);
    const newLogin = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: 'Matkhaumoi123' }).expect(200);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${newLogin.body.data.token}`).expect(200);
  });
});

describe('POST /auth/login và GET /auth/me', () => {
  it('đăng nhập thành công rồi gọi /me bằng token', async () => {
    await registerAccount();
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
    await registerAccount();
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
    await registerAccount();
    const login = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(200);
    const token = login.body.data.token;

    await User.updateOne({ email: renter.email }, { status: 'locked' });

    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(403);
    expect(me.body.error.code).toBe('ACCOUNT_LOCKED');
    const again = await request(app).post('/api/v1/auth/login').send({ email: renter.email, password: renter.password }).expect(403);
    expect(again.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('vai trò lấy từ DB: đổi vai trò thì JWT cũ không giữ quyền cũ', async () => {
    await registerAccount();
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
