import { z } from 'zod';

export const aiSearchSchema = z.object({
	query: z.string().trim().min(1, 'Cần nhập câu tìm kiếm').max(300, 'Câu tìm kiếm tối đa 300 ký tự'),
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(20).default(20),
});

export type AiSearchInput = z.infer<typeof aiSearchSchema>;
