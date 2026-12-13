import { z } from 'zod';

export const uploadSignatureQuerySchema = z.object({
	type: z.enum(['listings', 'roommate']).default('listings'),
});

export const uploadPublicIdParamsSchema = z.object({
	publicId: z.string().min(1).max(500).refine(
		(value) => value.split('/').every((segment) => segment && segment !== '.' && segment !== '..'),
		'publicId không hợp lệ',
	),
});

export type UploadSignatureQuery = z.infer<typeof uploadSignatureQuerySchema>;
