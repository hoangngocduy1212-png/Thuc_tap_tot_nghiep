import { AMENITY_MAX_DISTANCE_M, SCORE_WEIGHTS } from '../../../config/search';
import { scoreAmenities, type NearbyValues } from './amenityScore';
import { scoreFeatures } from './featureScore';
import { scorePrice } from './priceScore';

export type RankCriteria = { amenities: string[]; features: string[]; maxPrice: number | null };
export type RankListing = {
	price: number;
	features?: string[];
	nearby?: NearbyValues;
	createdAt?: Date | string;
};

export function rankListings<T extends RankListing>(listings: T[], criteria: RankCriteria, page = 1, limit = 20) {
	const ranked = listings.map((listing) => {
		const scoreDetail: { amenity?: number; price?: number; features?: number } = {};
		const weighted: Array<[number, number]> = [];
		const amenity = scoreAmenities(criteria.amenities, listing.nearby, AMENITY_MAX_DISTANCE_M);
		if (criteria.amenities.length) {
			scoreDetail.amenity = amenity.score;
			weighted.push([SCORE_WEIGHTS.amenity, amenity.score]);
		}
		if (criteria.maxPrice !== null) {
			const price = scorePrice(listing.price, criteria.maxPrice);
			scoreDetail.price = price;
			weighted.push([SCORE_WEIGHTS.price, price]);
		}
		const feature = scoreFeatures(criteria.features, listing.features ?? []);
		if (criteria.features.length) {
			scoreDetail.features = feature.score;
			weighted.push([SCORE_WEIGHTS.features, feature.score]);
		}
		const totalWeight = weighted.reduce((sum, [weight]) => sum + weight, 0);
		const score = totalWeight ? weighted.reduce((sum, [weight, value]) => sum + weight * value, 0) / totalWeight : 0;
		const reasonParts = [...amenity.matched, ...(criteria.maxPrice !== null ? [`giá ${(listing.price / 1_000_000).toLocaleString('vi-VN')} triệu`] : []), ...feature.matched.map((label) => `có ${label.toLocaleLowerCase('vi-VN')}`)];
		const notes = amenity.missing.map((name) => `${name} chưa có dữ liệu`);
		return { listing, score, scoreDetail, reason: reasonParts.length ? reasonParts.join(', ') : 'Tin đăng mới nhất', notes };
	});
	ranked.sort((left, right) => right.score - left.score || new Date(right.listing.createdAt ?? 0).getTime() - new Date(left.listing.createdAt ?? 0).getTime());
	const start = (page - 1) * limit;
	return { results: ranked.slice(start, start + limit), total: ranked.length, page, limit };
}
