import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { sendPasswordResetEmail, sendVerificationEmail } from '../../utils/mailer';
import { User } from '../users/user.model';
import type { ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from './auth.validation';

const BCRYPT_COST = 10;
// Hash giả để so sánh khi email không tồn tại: thời gian phản hồi không lộ email nào đã đăng ký
const DUMMY_HASH = bcrypt.hashSync('vinrent-dummy-password', BCRYPT_COST);

// ---------- Helpers ----------

interface UserLike {
  _id: Types.ObjectId;
  email: string;
  name: string;
  phone?: string | null;
  role: string;
  status: string;
  emailVerified: boolean;
  createdAt?: Date;
}

/** Chỉ trả các trường an toàn: không có passwordHash hay mã xác thực. */
export function toPublicUser(u: UserLike) {
  return {
    id: String(u._id),
    email: u.email,
    name: u.name,
    phone: u.phone ?? null,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    createdAt: u.createdAt,
  };
}

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Tạo mã xác thực: token gốc gửi qua email, DB chỉ lưu bản băm. */
function newVerifyToken() {
  const token = crypto.randomBytes(32).toString('hex'); // 64 ký tự hex
  return {
    token,
    hash: hashToken(token),
    expiresAt: new Date(Date.now() + env.EMAIL_VERIFY_EXPIRES_HOURS * 60 * 60 * 1000),
  };
}

function signToken(user: { _id: Types.ObjectId; role: string; authVersion?: number }): string {
  return jwt.sign({ role: user.role, authVersion: user.authVersion ?? 0 }, env.JWT_SECRET, {
    subject: String(user._id),
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

/** Gửi email nhưng không làm hỏng luồng chính: người dùng có thể bấm "Gửi lại". */
async function trySendVerification(email: string, name: string, token: string): Promise<boolean> {
  try {
    await sendVerificationEmail(email, name, token);
    return true;
  } catch (err) {
    console.error('[auth] Gửi email xác thực thất bại:', err);
    return false;
  }
}

// ---------- Nghiệp vụ ----------

export async function register(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  let user;
  try {
    user = await User.create({
      email: input.email,
      passwordHash,
      name: input.name,
      phone: input.phone,
      role: input.role,
      emailVerified: true,
    });
  } catch (err) {
    // Chỉ mục duy nhất của email chặn cả trường hợp hai yêu cầu đăng ký cùng lúc
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, ERROR_CODES.EMAIL_ALREADY_EXISTS, 'Email này đã được đăng ký');
    }
    throw err;
  }

  return { token: signToken(user), user: toPublicUser(user) };
}

export async function verifyEmail(token: string): Promise<void> {
  const user = await User.findOne({ emailVerifyTokenHash: hashToken(token) }).select(
    '+emailVerifyTokenHash +emailVerifyExpiresAt',
  );
  if (!user) throw new AppError(400, ERROR_CODES.INVALID_TOKEN, 'Mã xác thực không đúng hoặc đã được thay bằng mã mới');

  // Idempotent: bấm lại liên kết cũ sau khi đã xác thực vẫn báo thành công
  // (tránh lỗi khi trình duyệt/React gọi API hai lần). Chỉ lưu bản băm nên không rò rỉ gì.
  if (user.emailVerified) return;

  if (!user.emailVerifyExpiresAt || user.emailVerifyExpiresAt.getTime() < Date.now()) {
    throw new AppError(400, ERROR_CODES.TOKEN_EXPIRED, 'Mã xác thực đã hết hạn, vui lòng yêu cầu gửi lại');
  }

  user.emailVerified = true;
  await user.save();
}

/** Luôn trả về như thành công, kể cả khi email không tồn tại, để không lộ email nào đã đăng ký. */
export async function resendVerification(email: string): Promise<void> {
  const user = await User.findOne({ email });
  if (!user || user.emailVerified || user.status === 'locked') return;

  const verify = newVerifyToken();
  user.emailVerifyTokenHash = verify.hash;
  user.emailVerifyExpiresAt = verify.expiresAt;
  await user.save();
  await trySendVerification(user.email, user.name, verify.token);
}

export async function forgotPassword(input: ForgotPasswordInput): Promise<void> {
  const user = await User.findOne({ email: input.email });
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  user.resetPasswordTokenHash = hashToken(token);
  user.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  try {
    await sendPasswordResetEmail(user.email, user.name, token);
  } catch (err) {
    console.error('[auth] Gửi email đặt lại mật khẩu thất bại:', err);
  }
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const tokenHash = hashToken(input.token);
  const user = await User.findOne({ resetPasswordTokenHash: tokenHash }).select(
    '+passwordHash +resetPasswordTokenHash +resetPasswordExpiresAt',
  );
  if (!user) {
    throw new AppError(400, ERROR_CODES.INVALID_TOKEN, 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã được sử dụng');
  }
  if (!user.resetPasswordExpiresAt || user.resetPasswordExpiresAt.getTime() < Date.now()) {
    throw new AppError(400, ERROR_CODES.TOKEN_EXPIRED, 'Liên kết đặt lại mật khẩu đã hết hạn');
  }

  user.passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpiresAt = undefined;
  user.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  user.authVersion = (user.authVersion ?? 0) + 1;
  await user.save();
}

export async function login(input: LoginInput) {
  const user = await User.findOne({ email: input.email }).select('+passwordHash +authVersion');

  // Luôn so sánh mật khẩu (kể cả khi không có user) và dùng chung một thông báo lỗi
  const passwordOk = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    throw new AppError(401, ERROR_CODES.INVALID_CREDENTIALS, 'Email hoặc mật khẩu không đúng');
  }

  // Chỉ kiểm tra trạng thái sau khi mật khẩu đúng, tránh lộ trạng thái tài khoản cho người lạ
  if (user.status === 'locked') {
    throw new AppError(403, ERROR_CODES.ACCOUNT_LOCKED, 'Tài khoản đã bị khóa. Vui lòng liên hệ email hỗ trợ');
  }
  return { token: signToken(user), user: toPublicUser(user) };
}

export async function getMe(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Tài khoản không tồn tại');
  return toPublicUser(user);
}
