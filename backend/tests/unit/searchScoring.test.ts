import { describe, expect, it } from 'vitest';
import { rankListings } from '../../src/modules/search/scoring/rank';
import { scoreAmenities } from '../../src/modules/search/scoring/amenityScore';

describe('AI search scoring', () => {
	it('renormalizes weights when amenities were not requested', () => {
		const ranked = rankListings([
			{ price: 2_000_000, features: ['loft'], createdAt: new Date('2026-01-01') },
		], { amenities: [], maxPrice: 3_000_000, features: ['loft', 'aircon'] });
		expect(ranked.results[0].score).toBeCloseTo((0.35 * 1 + 0.25 * 0.5) / 0.6);
	});

	it('scores missing nearby data as zero and returns a note source', () => {
		expect(scoreAmenities(['market'], {}, 2000)).toEqual({ score: 0, matched: [], missing: ['Chợ'] });
	});
});