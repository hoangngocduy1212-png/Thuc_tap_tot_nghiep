import type { RequestHandler } from 'express';
import type { Role } from '../constants/roles';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';

/** Dùng SAU requireAuth. Ví dụ: router.post('/', requireAuth, requireRole('landlord'), handler) */
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Bạn cần đăng nhập');
    if (!roles.includes(req.user.role)) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không có quyền thực hiện thao tác này');
    }
    next();
  };
