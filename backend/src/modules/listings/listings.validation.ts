import { z } from 'zod';
import { LISTING_STATUS, ROOM_STATUS } from '../../constants/statuses';
import { FEATURE_CODES } from '../../constants/features';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');
const optionalNumber = (min: number) => z.coerce.number().finite().min(min).optional();
const locationSchema = z.object({
	type: z.literal('Point'),
	coordinates: z.tuple([
		z.number().finite().min(-180).max(180),
		z.number().finite().min(-90).max(90),
	]),
});
const imageSchema = z.object({
	url: z.string().url().max(2048),
	publicId: z.string().trim().min(1).max(255).refine(
		(value) => value.split('/').every((segment) => segment && segment !== '.' && segment !== '..'),
		'publicId không hợp lệ',
	),
});
const csvValues = (maxItems: number) => z.string().optional().transform((value) =>
	value ? value.split(',').map((item) => item.trim()).filter(Boolean).slice(0, maxItems) : [],
);

export const listingIdParamsSchema = z.object({ id: objectIdSchema });

export const createListingSchema = z.object({
	title: z.string().trim().min(1).max(200).optional(),
	description: z.string().trim().min(1).max(5000).optional(),
	price: optionalNumber(0),
	area: optionalNumber(0),
	address: z.string().trim().max(500).optional(),
	areaId: objectIdSchema.optional(),
	location: locationSchema.optional(),
	images: z.array(imageSchema).max(20).optional(),
	features: z.array(z.enum(FEATURE_CODES)).max(FEATURE_CODES.length).optional(),
});

export const updateListingSchema = createListingSchema.refine((value) => Object.keys(value).length > 0, {
	message: 'Cần ít nhất một trường cần cập nhật',
});

const publicListingQueryBaseSchema = z.object({
	areaId: csvValues(20).transform((ids, ctx) => {
		if (ids.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
			ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'areaId phải chứa các ID hợp lệ' });
			return z.NEVER;
		}
		return ids;
	}),
	minPrice: optionalNumber(0),
	maxPrice: optionalNumber(0),
	minArea: optionalNumber(0),
	maxArea: optionalNumber(0),
	features: csvValues(30),
	amenities: csvValues(20).refine((codes) => codes.every((code) => /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(code)), 'Mã tiện ích không hợp lệ'),
	lat: z.coerce.number().finite().min(-90).max(90).optional(),
	lng: z.coerce.number().finite().min(-180).max(180).optional(),
	radius: z.coerce.number().finite().positive().max(100_000).optional(),
	sort: z.enum(['price', '-price', '-createdAt', 'distance']).default('-createdAt'),
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(50).default(20),
});

const validatePublicQuery = (query: {
	lat?: number;
	lng?: number;
	radius?: number;
	sort: string;
	minPrice?: number;
	maxPrice?: number;
	minArea?: number;
	maxArea?: number;
}, ctx: z.RefinementCtx) => {
	if ((query.lat === undefined) !== (query.lng === undefined)) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lat'], message: 'lat và lng phải được truyền cùng nhau' });
	}
	if (query.sort === 'distance' && query.lat === undefined) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sort'], message: 'sort=distance cần lat và lng' });
	}
	if (query.radius !== undefined && query.lat === undefined) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['radius'], message: 'radius cần lat và lng' });
	}
	if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxPrice'], message: 'maxPrice phải lớn hơn hoặc bằng minPrice' });
	}
	if (query.minArea !== undefined && query.maxArea !== undefined && query.minArea > query.maxArea) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxArea'], message: 'maxArea phải lớn hơn hoặc bằng minArea' });
	}
};

export const publicListingQuerySchema = publicListingQueryBaseSchema.superRefine(validatePublicQuery);

export const mapListingQuerySchema = publicListingQueryBaseSchema.extend({
	limit: z.coerce.number().int().positive().max(500).default(500),
	page: z.coerce.number().int().positive().default(1),
}).superRefine(validatePublicQuery);

const booleanQuery = z.preprocess((value) => {
	if (value === 'true') return true;
	if (value === 'false') return false;
	return value;
}, z.boolean().optional());

export const landlordListingQuerySchema = z.object({
	status: z.enum(LISTING_STATUS).optional(),
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(50).default(20),
});

export const adminListingQuerySchema = z.object({
	status: z.enum(LISTING_STATUS).optional(),
	hasRevision: booleanQuery,
	possibleDuplicate: booleanQuery,
	page: z.coerce.number().int().positive().default(1),
	limit: z.coerce.number().int().positive().max(50).default(20),
});

export const roomStatusSchema = z.object({ roomStatus: z.enum(ROOM_STATUS) });
export const rejectListingSchema = z.object({ reason: z.string().trim().min(1).max(1000) });
export const lockListingSchema = z.object({ reason: z.string().trim().min(1).max(1000) });

export const directionsQuerySchema = z.object({
	fromLat: z.coerce.number().finite().min(-90).max(90),
	fromLng: z.coerce.number().finite().min(-180).max(180),
	toListingId: objectIdSchema.optional(),
	toLat: z.coerce.number().finite().min(-90).max(90).optional(),
	toLng: z.coerce.number().finite().min(-180).max(180).optional(),
}).refine((value) => Boolean(value.toListingId) || (value.toLat !== undefined && value.toLng !== undefined), {
	message: 'Cần truyền toListingId hoặc toLat và toLng',
});

export const listingDirectionsQuerySchema = z.object({
	fromLat: z.coerce.number().finite().min(-90).max(90),
	fromLng: z.coerce.number().finite().min(-180).max(180),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type PublicListingQuery = z.infer<typeof publicListingQuerySchema>;
