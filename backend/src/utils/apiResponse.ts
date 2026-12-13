import type { Response } from 'express';

interface SendOptions {
  status?: number;
  meta?: Record<string, unknown>;
}

/** Phản hồi thành công theo định dạng chung: { success: true, data, meta? } */
export function sendSuccess<T>(res: Response, data: T, { status = 200, meta }: SendOptions = {}): void {
  res.status(status).json(meta ? { success: true, data, meta } : { success: true, data });
}
