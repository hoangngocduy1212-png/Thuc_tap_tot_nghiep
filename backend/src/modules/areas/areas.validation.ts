import { z } from 'zod';
import { AREA_LEVEL, AREA_TYPE, LEGACY_PROVINCE } from '../../constants/statuses';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');
const aliasesSchema = z.array(z.string().trim().min(1).max(120)).max(100);

export const listAreasSchema = z.object({
	level: z.enum(AREA_LEVEL).optional(),
	parentId: objectIdSchema.optional(),
	q: z.string().trim().min(1).max(120).optional(),
	type: z.enum(AREA_TYPE).optional(),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const resolveAreaSchema = z.object({
	q: z.string().trim().min(1).max(120),
});

export const createAreaSchema = z
	.object({
		code: z.string().trim().min(1).max(20).optional(),
		name: z.string().trim().min(1).max(150),
		aliases: aliasesSchema.default([]),
		level: z.enum(AREA_LEVEL),
		type: z.enum(AREA_TYPE).optional(),
		parentId: objectIdSchema.nullable().optional(),
		legacyProvince: z.enum(LEGACY_PROVINCE).optional(),
	})
	.superRefine((value, context) => {
		if (value.level === AREA_LEVEL[0] && value.parentId) {
			context.addIssue({ code: z.ZodIssueCode.custom, path: ['parentId'], message: 'Tỉnh/thành không có khu vực cha' });
		}
	});

export const areaIdParamsSchema = z.object({
	id: objectIdSchema,
});

export const updateAreaSchema = z
	.object({
		name: z.string().trim().min(1).max(150).optional(),
		aliases: aliasesSchema.optional(),
	})
	.refine((value) => value.name !== undefined || value.aliases !== undefined, 'Cần ít nhất một trường để cập nhật');

export const setAreaHiddenSchema = z.object({
	hidden: z.boolean(),
});

export type ListAreasInput = z.infer<typeof listAreasSchema>;
export type CreateAreaInput = z.infer<typeof createAreaSchema>;
export type UpdateAreaInput = z.infer<typeof updateAreaSchema>;
