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

export function createSearchLimiter(skipInTests = env.NODE_ENV === 'test') {
  return rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipInTests,
    keyGenerator: (req) => req.auth?.userId ? `account:${req.auth.userId}` : `ip:${req.ip ?? 'unknown'}`,
    handler: (_req, _res, next) =>
      next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau')),
  });
}

export const searchLimiter = createSearchLimiter();

/** Quên mật khẩu: giới hạn riêng theo IP và theo email để chống spam. */
export const forgotPasswordIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (req) => `ip:${req.ip ?? 'unknown'}`,
  handler: (_req, _res, next) =>
    next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau')),
});

export const forgotPasswordEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'invalid';
    return `email:${email}`;
  },
  handler: (_req, _res, next) =>
    next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau')),
});

export const directionsLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (req) => `ip:${req.ip ?? 'unknown'}`,
  handler: (_req, _res, next) => next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn thao tác chỉ đường quá nhiều lần, vui lòng thử lại sau')),
});

export function createChatMessageLimiter(skipInTests = env.NODE_ENV === 'test') {
  return rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => skipInTests,
    keyGenerator: (req) => req.auth?.userId ? `account:${req.auth.userId}` : `ip:${req.ip ?? 'unknown'}`,
    handler: (_req, _res, next) => next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Bạn gửi tin nhắn quá nhanh, vui lòng thử lại sau')),
  });
}
