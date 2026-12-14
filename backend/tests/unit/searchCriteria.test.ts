import { describe, expect, it } from 'vitest';
import { validateLlmCriteria, validateSearchQuery } from '../../src/modules/search/ai/criteriaValidator';

describe('AI search criteria validation', () => {
	it('strips unknown root properties and filters unknown amenity and feature codes', () => {
		const parsed = validateLlmCriteria({
			$where: { $ne: null },
			areaText: 'Thủ Đức', minPrice: null, maxPrice: 3_000_000,
			amenities: ['market', '{"$where":{"$ne":null}}', 'unknown'],
			features: ['loft', 'unknown_feature'],
		});
		expect(parsed).toEqual({ areaText: 'Thủ Đức', minPrice: null, maxPrice: 3_000_000, amenities: ['market'], features: ['loft'] });
	});

	it('rejects object-valued criteria and user questions longer than 300 characters', () => {
		expect(() => validateLlmCriteria({ areaText: { $where: 'true' } })).toThrow();
		expect(() => validateSearchQuery('x'.repeat(301))).toThrow();
	});
});