import type { ErrorCode } from '../constants/errorCodes';

/** Lỗi nghiệp vụ có mã HTTP và mã lỗi riêng; errorHandler biến nó thành phản hồi chuẩn. */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
