import { ZodError } from 'zod';
import { env } from '../../config/env';
import { SEARCH_AI_DEADLINE_MS, SEARCH_DB_RESERVE_MS } from '../../config/search';
import { AMENITY_TYPE_DEFINITIONS } from '../../constants/amenities';
import { FEATURE_CATALOG } from '../../constants/features';
import { buildPublicListingBaseFilter } from '../listings/listings.service';
import { Listing } from '../listings/listing.model';
import { SearchLog } from './searchLog.model';
import { resolveAreaQuery, type AreaResolution } from './ai/areaResolver';
import { requestCriteria } from './ai/llmClient';
import { validateSearchQuery, type SearchCriteria } from './ai/criteriaValidator';
import { rankListings, type RankListing } from './scoring/rank';
import type { AiSearchInput } from './search.validation';
import { normalizeVietnameseText } from '../../utils/text';

export type SearchDependencies = {
	parse: typeof requestCriteria;
	resolveArea: typeof resolveAreaQuery;
	loadCandidates: (filter: Record<string, unknown>, maxTimeMs: number) => Promise<Array<Record<string, any>>>;
	writeLog: (entry: Record<string, unknown>) => Promise<unknown>;
	now: () => number;
};

const dependencies: SearchDependencies = {
	parse: requestCriteria,
	resolveArea: resolveAreaQuery,
	loadCandidates: (filter, maxTimeMs) => Listing.find(filter)
		.select('_id title price area address areaId location images features nearby avgRating reviewCount createdAt')
		.sort({ createdAt: -1, _id: -1 }).limit(300).maxTimeMS(maxTimeMs).lean(),
	writeLog: (entry) => SearchLog.create(entry),
	now: () => Date.now(),
};

const amenityFallbackSynonyms: Record<string, string[]> = {
	market: ['chợ', 'cho', 'market'],
	supermarket: ['siêu thị', 'sieu thi', 'supermarket'],
	school: ['trường học', 'truong hoc', 'trường', 'truong', 'school'],
	hospital: ['bệnh viện', 'benh vien', 'bệnh xá', 'benh xa', 'hospital'],
	busStop: ['trạm xe buýt', 'tram xe buyt', 'trạm bus', 'tram bus', 'bus stop'],
	busStation: ['bến xe', 'ben xe', 'bến xe bus', 'ben xe bus', 'bus station'],
};

function extractPrice(query: string) {
	const text = normalizeVietnameseText(query);
	const match = text.match(/(?:duoi|toi da|khong qua|tren|tu|khoang)?\s*(\d+(?:[.,]\d+)?)\s*(trieu|tr|m|k)\b/);
	if (!match) return { minPrice: null, maxPrice: null };
	const numeric = Number(match[1].replace(',', '.'));
	const multiplier = match[2] === 'k' ? 1_000 : ['trieu', 'tr', 'm'].includes(match[2]) ? 1_000_000 : 1;
	const amount = Math.round(numeric * multiplier);
	if (amount < 300_000 || amount > 100_000_000) return { minPrice: null, maxPrice: null };
	if (/\b(tren|tu)\b/.test(text)) return { minPrice: amount, maxPrice: null };
	return { minPrice: null, maxPrice: amount };
}

function extractFallbackCriteria(query: string): SearchCriteria {
	const normalized = normalizeVietnameseText(query);
	const amenities: string[] = [];
	for (const amenity of AMENITY_TYPE_DEFINITIONS) {
		const synonyms = [...(amenityFallbackSynonyms[amenity.code] ?? []), amenity.code];
		if (synonyms.some((word) => normalized.includes(normalizeVietnameseText(word)))) amenities.push(amenity.code);
	}
	const features = FEATURE_CATALOG.filter((feature) => feature.synonyms.some((word) => normalized.includes(normalizeVietnameseText(word)))).map(({ code }) => code);
	let areaText = normalized;
	areaText = areaText.replace(/\b\d+(?:[.,]\d+)?\s*(?:trieu|tr|m|k)\b/g, ' ');
	for (const words of Object.values(amenityFallbackSynonyms)) {
		for (const word of words) areaText = areaText.replace(new RegExp(escapeRegExp(normalizeVietnameseText(word)), 'g'), ' ');
	}
	for (const amenity of AMENITY_TYPE_DEFINITIONS) areaText = areaText.replace(new RegExp(escapeRegExp(amenity.code.toLowerCase()), 'g'), ' ');
	for (const feature of FEATURE_CATALOG) for (const word of feature.synonyms) areaText = areaText.replace(new RegExp(escapeRegExp(normalizeVietnameseText(word)), 'g'), ' ');
	areaText = areaText.replace(/\b(tim|phong|tro|o|tai|khu vuc|thanh pho|tp|gan|co|duoi|tren|toi da|khong qua|gia|moi|thang)\b/g, ' ')
		.replace(/[,.!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
	return { areaText: areaText || null, ...extractPrice(query), amenities: [...new Set(amenities)], features: [...new Set(features)] };
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isInvalidStructuredOutput(error: unknown): boolean {
	return error instanceof SyntaxError || error instanceof ZodError;
}

async function withinDeadline<T>(promise: Promise<T>, deadline: number, now: () => number): Promise<T> {
	const remaining = deadline - now();
	if (remaining <= 0) throw new Error('Search deadline exceeded');
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<T>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Search deadline exceeded')), remaining); }),
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

async function resolveWithDeadline(query: string | null, deadline: number, deps: SearchDependencies): Promise<AreaResolution> {
	return withinDeadline(deps.resolveArea(query), deadline, deps.now);
}

function makeCriteriaForResponse(criteria: SearchCriteria, areaIds: string[]) {
	return { areaText: criteria.areaText, areaIds, minPrice: criteria.minPrice, maxPrice: criteria.maxPrice, amenities: criteria.amenities, features: criteria.features };
}

export async function runAiSearch(input: AiSearchInput, userId?: string, overrides: Partial<SearchDependencies> = {}) {
	const deps = { ...dependencies, ...overrides };
	const query = validateSearchQuery(input.query);
	const started = deps.now();
	const deadline = started + SEARCH_AI_DEADLINE_MS;
	let parsedCriteria: SearchCriteria | null = null;
	let usedAI = false;
	let fallback = false;
	let resultCount = 0;
	let payload: Record<string, unknown>;

	try {
		let criteria: SearchCriteria;
		for (let attempt = 0; ; attempt += 1) {
			const timeForLlm = Math.min(env.LLM_TIMEOUT_MS, deadline - deps.now() - SEARCH_DB_RESERVE_MS);
			if (timeForLlm <= 0) throw new Error('No AI time remaining');
			try {
				const parseDeadline = deps.now() + timeForLlm;
				criteria = await withinDeadline(deps.parse(query, timeForLlm), parseDeadline, deps.now);
				break;
			} catch (error) {
				if (attempt === 0 && isInvalidStructuredOutput(error) && deadline - deps.now() > SEARCH_DB_RESERVE_MS) continue;
				throw error;
			}
		}
		parsedCriteria = criteria;
		usedAI = true;
		const resolution = await resolveWithDeadline(criteria.areaText, deadline, deps);
		if (resolution.mode === 'clarify') {
			payload = { mode: 'clarify', question: resolution.question, options: resolution.options, durationMs: deps.now() - started };
		} else {
			const criteriaResponse = makeCriteriaForResponse(criteria, resolution.areaIds);
			const filter = buildPublicListingBaseFilter({ areaId: resolution.areaIds, minPrice: criteria.minPrice ?? undefined, maxPrice: criteria.maxPrice ?? undefined });
			const candidates = await withinDeadline(deps.loadCandidates(filter, Math.max(1, deadline - deps.now())), deadline, deps.now);
			const ranked = rankListings(candidates as unknown as RankListing[], criteria, input.page, input.limit);
			resultCount = ranked.total;
			payload = { mode: 'ai', criteria: criteriaResponse, results: ranked.results, meta: { page: ranked.page, limit: ranked.limit, total: ranked.total }, durationMs: deps.now() - started };
		}
	} catch {
		fallback = true;
		parsedCriteria = extractFallbackCriteria(query);
		let areaIds: string[] = [];
		if (parsedCriteria.areaText) {
			try {
				const resolution = await resolveWithDeadline(parsedCriteria.areaText, deadline, deps);
				if (resolution.mode === 'resolved') areaIds = resolution.areaIds;
			} catch {
				areaIds = [];
			}
		}
		payload = {
			mode: 'fallback',
			message: 'AI tạm thời không khả dụng',
			prefilledFilter: {
				...(areaIds.length ? { areaId: areaIds } : {}),
				...(parsedCriteria.minPrice !== null ? { minPrice: parsedCriteria.minPrice } : {}),
				...(parsedCriteria.maxPrice !== null ? { maxPrice: parsedCriteria.maxPrice } : {}),
				amenities: parsedCriteria.amenities,
				features: parsedCriteria.features,
			},
			durationMs: deps.now() - started,
		};
	}

	const durationMs = deps.now() - started;
	if ('durationMs' in payload) payload.durationMs = durationMs;
	const logEntry: Record<string, unknown> = {
		...(userId ? { userId } : {}), query, parsedCriteria, usedAI, fallback, durationMs, resultCount,
	};
	await deps.writeLog(logEntry);
	return payload;
}
