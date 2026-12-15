import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

export const reviewListingParamsSchema = z.object({ id: objectIdSchema });
export const reviewIdParamsSchema = z.object({ id: objectIdSchema });

export const reviewListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
});

export const createReviewSchema = z.object({
  appointmentId: objectIdSchema,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).default(''),
});

export const updateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).default(''),
});

export const replyReviewSchema = z.object({
  ownerReply: z.string().trim().min(1).max(2000),
});
