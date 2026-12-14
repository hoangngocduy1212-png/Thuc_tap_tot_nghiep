import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';
import { checkAccountStatus } from './checkAccountStatus';
import type { Role } from '../constants/roles';

/** Bước 1: xác minh chữ ký và hạn của JWT, gắn req.auth. Chưa kiểm tra trạng thái tài khoản. */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Bạn cần đăng nhập');
  }
  try {
    const payload = jwt.verify(header.slice(7), env.JWT_SECRET);
    if (typeof payload === 'string' || !payload.sub) throw new Error('payload không hợp lệ');
    req.auth = {
      userId: String(payload.sub),
      role: payload.role as Role,
      issuedAt: typeof payload.iat === 'number' ? payload.iat : undefined,
      authVersion: typeof payload.authVersion === 'number' ? payload.authVersion : 0,
    };
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, ERROR_CODES.TOKEN_EXPIRED, 'Phiên đăng nhập đã hết hạn');
    }
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Phiên đăng nhập không hợp lệ');
  }
}

/** Dùng cho route bắt buộc đăng nhập: JWT hợp lệ + tài khoản còn hoạt động (đọc DB mỗi yêu cầu). */
export const requireAuth: RequestHandler[] = [authenticate, checkAccountStatus];

/**
 * Dùng cho route công khai nhưng hiển thị thêm khi có đăng nhập
 * (vd GET /listings/:id chỉ trả số điện thoại chủ trọ khi req.user tồn tại).
 * Không có header Authorization thì bỏ qua; có nhưng sai thì vẫn trả 401.
 */
export const optionalAuth: RequestHandler = (req, res, next) => {
  if (!req.headers.authorization) return next();
  authenticate(req, res, (err?: unknown) => {
    if (err) return next(err);
    checkAccountStatus(req, res, next);
  });
};
