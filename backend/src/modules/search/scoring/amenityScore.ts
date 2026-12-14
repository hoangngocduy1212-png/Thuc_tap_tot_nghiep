import { AMENITY_TYPE_DEFINITIONS } from '../../../constants/amenities';

export type NearbyValues = Map<string, number> | Record<string, unknown> | null | undefined;

function nearbyValue(nearby: NearbyValues, code: string): number | undefined {
	const value = nearby instanceof Map ? nearby.get(code) : nearby?.[code];
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function scoreAmenities(requested: string[], nearby: NearbyValues, maxDistanceM: number) {
	if (!requested.length) return { score: 0, matched: [] as string[], missing: [] as string[] };
	const matched: string[] = [];
	const missing: string[] = [];
	let total = 0;
	for (const code of requested) {
		const distance = nearbyValue(nearby, code);
		if (distance === undefined) {
			missing.push(AMENITY_TYPE_DEFINITIONS.find((item) => item.code === code)?.name ?? code);
			continue;
		}
		const score = Math.max(0, 1 - distance / maxDistanceM);
		total += score;
		matched.push(`${AMENITY_TYPE_DEFINITIONS.find((item) => item.code === code)?.name ?? code} ${Math.round(distance)} m`);
	}
	return { score: total / requested.length, matched, missing };
}