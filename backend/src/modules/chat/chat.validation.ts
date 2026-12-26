import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

export const conversationListingParamsSchema = z.object({ id: objectIdSchema });
export const conversationIdParamsSchema = z.object({ id: objectIdSchema });
export const sendMessageSchema = z.object({ content: z.string().trim().min(1).max(4000), clientId: z.string().min(1).max(80).optional() });
export const landlordConversationSchema = z.object({ listingId: objectIdSchema });
export const appointmentConversationSchema = z.object({ appointmentId: objectIdSchema });
export const messagesQuerySchema = z.object({
  before: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  limit: z.coerce.number().int().positive().max(100).default(30),
});
export const conversationsQuerySchema = z.object({
  type: z.enum(['landlord', 'roommate', 'all']).optional(),
  listingId: objectIdSchema.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
});
