import { z } from 'zod';

export const tenancyIdParamsSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'ID lời mời không hợp lệ') });
export const createTenancySchema = z.object({ listingId: z.string().regex(/^[a-f\d]{24}$/i), renterEmail: z.string().email() });
export const landlordTenanciesQuerySchema = z.object({ listingId: z.string().regex(/^[a-f\d]{24}$/i).optional(), status: z.enum(['pending', 'active', 'declined', 'expired', 'revoked']).optional() });