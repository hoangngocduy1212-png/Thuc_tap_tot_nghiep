import { FEATURE_CATALOG } from '../../../constants/features';

export function scoreFeatures(requested: string[], listingFeatures: string[]) {
	if (!requested.length) return { score: 0, matched: [] as string[] };
	const present = new Set(listingFeatures);
	const codes = requested.filter((code) => present.has(code));
	return {
		score: codes.length / requested.length,
		matched: codes.map((code) => FEATURE_CATALOG.find((feature) => feature.code === code)?.label ?? code),
	};
}