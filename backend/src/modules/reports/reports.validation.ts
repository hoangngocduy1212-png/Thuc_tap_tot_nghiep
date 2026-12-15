import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

export const createReportSchema = z.object({
  targetType: z.enum(['listing','review','roommatePost','comment']),
  targetId: objectIdSchema,
  reason: z.enum(['fake','wrong_price','scam','offensive','spam']),
  note: z.string().trim().max(1000).optional(),
});
