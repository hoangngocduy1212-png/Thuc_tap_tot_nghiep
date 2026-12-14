import { z } from 'zod';
import { AMENITY_TYPE_DEFINITIONS } from '../../../constants/amenities';
import { FEATURE_CODES } from '../../../constants/features';

export const searchCriteriaSchema = z.object({
	areaText: z.string().trim().min(1).max(120).nullable(),
	minPrice: z.number().finite().int().min(300_000).max(100_000_000).nullable(),
	maxPrice: z.number().finite().int().min(300_000).max(100_000_000).nullable(),
	amenities: z.array(z.string()).max(20),
	features: z.array(z.string()).max(FEATURE_CODES.length),
}).superRefine((criteria, ctx) => {
	if (criteria.minPrice !== null && criteria.maxPrice !== null && criteria.minPrice > criteria.maxPrice) {
		ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['minPrice'], message: 'minPrice must not exceed maxPrice' });
	}
});

export type SearchCriteria = {
	areaText: string | null;
	minPrice: number | null;
	maxPrice: number | null;
	amenities: string[];
	features: string[];
};

export function validateLlmCriteria(value: unknown): SearchCriteria {
	const parsed = searchCriteriaSchema.parse(value);
	const amenityCodes = new Set(AMENITY_TYPE_DEFINITIONS.map(({ code }) => code));
	const featureCodes = new Set<string>(FEATURE_CODES);
	return {
		...parsed,
		amenities: [...new Set(parsed.amenities.filter((code) => amenityCodes.has(code as never)))],
		features: [...new Set(parsed.features.filter((code) => featureCodes.has(code)))],
	};
}

export function validateSearchQuery(query: unknown): string {
	return z.string().trim().min(1).max(300).parse(query);
}
