import { z } from 'zod';
import { AMENITY_MAX_RESULTS } from '../../constants/amenities';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

const bboxSchema = z
	.string()
	.trim()
	.transform((value, context) => {
		const coordinates = value.split(',').map((part) => Number(part.trim()));
		if (coordinates.length !== 4 || coordinates.some((coordinate) => !Number.isFinite(coordinate))) {
			context.addIssue({ code: z.ZodIssueCode.custom, message: 'bbox cần có minLng,minLat,maxLng,maxLat' });
			return z.NEVER;
		}
		return coordinates as [number, number, number, number];
	})
	.superRefine(([minLng, minLat, maxLng, maxLat], context) => {
		if (minLng < -180 || maxLng > 180 || minLat < -90 || maxLat > 90 || minLng >= maxLng || minLat >= maxLat) {
			context.addIssue({ code: z.ZodIssueCode.custom, message: 'bbox không hợp lệ' });
		}
	});

export const listAmenityTypesSchema = z.object({});

export const listAmenitiesSchema = z.object({
	typeId: objectIdSchema.optional(),
	bbox: bboxSchema.optional(),
	limit: z.coerce.number().int().min(1).max(AMENITY_MAX_RESULTS).default(AMENITY_MAX_RESULTS),
});

export const amenityIdParamsSchema = z.object({ id: objectIdSchema });

export const createAmenityTypeSchema = z.object({
	code: z.string().trim().regex(/^[a-z][A-Za-z0-9_]{0,49}$/, 'Mã loại tiện ích không hợp lệ'),
	name: z.string().trim().min(1).max(100),
});

export const updateAmenityTypeSchema = z
	.object({ name: z.string().trim().min(1).max(100) })
	.strict();

export const setAmenityTypeHiddenSchema = z.object({ hidden: z.boolean() });

const pointSchema = z.object({
	type: z.literal('Point').default('Point'),
	coordinates: z.tuple([
		z.number().finite().min(-180).max(180),
		z.number().finite().min(-90).max(90),
	]),
});

export const createAmenitySchema = z.object({
	typeId: objectIdSchema,
	name: z.string().trim().min(1).max(200).nullable().optional(),
	location: pointSchema,
});

export const setAmenityHiddenSchema = z.object({ hidden: z.boolean() });

export type ListAmenitiesInput = z.infer<typeof listAmenitiesSchema>;
export type CreateAmenityTypeInput = z.infer<typeof createAmenityTypeSchema>;
export type UpdateAmenityTypeInput = z.infer<typeof updateAmenityTypeSchema>;
export type CreateAmenityInput = z.infer<typeof createAmenitySchema>;
