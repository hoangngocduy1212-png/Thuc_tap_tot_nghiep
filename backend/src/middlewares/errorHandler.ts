import type { ErrorRequestHandler, RequestHandler } from 'express';
import { env } from '../config/env';
import { ERROR_CODES } from '../constants/errorCodes';
import { AppError } from '../utils/appError';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, ERROR_CODES.NOT_FOUND, `Không tìm thấy ${req.method} ${req.originalUrl}`));
};

function body(code: string, message: string, details?: unknown) {
  return { success: false, error: { code, message, ...(details !== undefined ? { details } : {}) } };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json(body(err.code, err.message, err.details));
    return;
  }
  // JSON body sai cú pháp
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json(body(ERROR_CODES.VALIDATION_ERROR, 'JSON không hợp lệ'));
    return;
  }
  // Vi phạm chỉ mục duy nhất của MongoDB mà service chưa bắt
  if (err?.code === 11000) {
    res.status(409).json(body(ERROR_CODES.VALIDATION_ERROR, 'Dữ liệu bị trùng', err.keyValue));
    return;
  }

  console.error('[error]', err);
  res
    .status(500)
    .json(
      body(
        ERROR_CODES.INTERNAL_ERROR,
        env.NODE_ENV === 'production' ? 'Lỗi hệ thống' : String(err?.message ?? err),
      ),
    );
};
