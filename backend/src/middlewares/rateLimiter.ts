import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';

/** Chống dò mật khẩu / spam đăng ký: 30 lượt mỗi 15 phút cho mỗi IP. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, _res, next) =>
    next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau')),
});

// Giới hạn 10 lượt/phút cho /search/ai và /chat/bot/messages sẽ thêm ở module search/chat.
