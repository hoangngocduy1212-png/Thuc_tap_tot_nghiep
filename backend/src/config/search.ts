import { env } from './env';

export const SEARCH_AI_DEADLINE_MS = env.SEARCH_AI_DEADLINE_MS;
export const SEARCH_DB_RESERVE_MS = env.SEARCH_DB_RESERVE_MS;
export const AMENITY_MAX_DISTANCE_M = env.SEARCH_AMENITY_MAX_DISTANCE_M;
export const SCORE_WEIGHTS = {
	amenity: env.SEARCH_SCORE_WEIGHT_AMENITY,
	price: env.SEARCH_SCORE_WEIGHT_PRICE,
	features: env.SEARCH_SCORE_WEIGHT_FEATURES,
} as const;