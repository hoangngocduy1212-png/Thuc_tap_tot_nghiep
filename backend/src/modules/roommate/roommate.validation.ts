import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');
const imageSchema = z.object({ url: z.string().url(), publicId: z.string().trim().min(1).max(300) }).strict();

export const postIdParamsSchema = z.object({ id: objectId });
export const commentIdParamsSchema = z.object({ id: objectId });

const postFields = {
	title: z.string().trim().min(5).max(200),
	description: z.string().trim().max(5000).default(''),
	images: z.array(imageSchema).max(8).default([]),
	sharePrice: z.coerce.number().finite().min(0).max(1_000_000_000),
	slotsNeeded: z.coerce.number().int().min(1).max(20),
	requirements: z.string().trim().max(2000).default(''),
};

export const createPostSchema = z.object(postFields).strict();
export const updatePostSchema = z.object({
	title: postFields.title.optional(),
	description: postFields.description.optional(),
	images: postFields.images.optional(),
	sharePrice: postFields.sharePrice.optional(),
	slotsNeeded: postFields.slotsNeeded.optional(),
	requirements: postFields.requirements.optional(),
}).strict().refine((body) => Object.keys(body).length > 0, 'Cần ít nhất một trường để cập nhật');

export const closePostSchema = z.object({ status: z.enum(['filled', 'closed']) }).strict();
export const listPostsQuerySchema = z.object({
	areaId: objectId.optional(),
	minPrice: z.coerce.number().finite().min(0).optional(),
	maxPrice: z.coerce.number().finite().min(0).optional(),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(50).default(12),
}).refine((query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice, 'Khoảng giá không hợp lệ');

export const createCommentSchema = z.object({
	content: z.string().trim().min(1).max(1000),
	parentId: objectId.optional(),
}).strict();
export const updateCommentSchema = z.object({ content: z.string().trim().min(1).max(1000) }).strict();
