import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

export const conversationListingParamsSchema = z.object({ id: objectIdSchema });
export const conversationIdParamsSchema = z.object({ id: objectIdSchema });
export const sendMessageSchema = z.object({ content: z.string().trim().min(1).max(4000) });
export const landlordConversationSchema = z.object({ listingId: objectIdSchema });
export const messagesQuerySchema = z.object({
  before: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});
