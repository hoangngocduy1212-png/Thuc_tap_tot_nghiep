import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';

type Schemas = { body?: ZodTypeAny; query?: ZodTypeAny; params?: ZodTypeAny };

/** Kiểm tra và làm sạch body/query/params bằng zod; dữ liệu đã parse được gán lại vào req. */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    for (const key of ['body', 'query', 'params'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        throw new AppError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'Dữ liệu không hợp lệ',
          result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        );
      }
      (req as unknown as Record<string, unknown>)[key] = result.data;
    }
    next();
  };
