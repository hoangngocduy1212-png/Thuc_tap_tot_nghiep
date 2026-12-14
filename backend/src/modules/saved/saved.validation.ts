import { z } from 'zod';

export const savedListingParamsSchema = z.object({
	listingId: z.string().regex(/^[a-f\d]{24}$/i, 'ID tin đăng không hợp lệ'),
});
