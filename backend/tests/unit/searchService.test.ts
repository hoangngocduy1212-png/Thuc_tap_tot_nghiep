import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAiSearch, type SearchDependencies } from '../../src/modules/search/search.service';
import type { SearchCriteria } from '../../src/modules/search/ai/criteriaValidator';

const criteria: SearchCriteria = {
	areaText: 'Phường Thử Nghiệm', minPrice: null, maxPrice: 3_000_000, amenities: ['market'], features: ['loft'],
};

function testDependencies(overrides: Partial<SearchDependencies> = {}): SearchDependencies {
	return {
		parse: async () => criteria,
		resolveArea: async () => ({ mode: 'resolved', areaIds: ['ward-id'], areas: [{ id: 'ward-id', name: 'Phường Thử Nghiệm' }] }),
		loadCandidates: async () => [{ _id: 'listing-id', title: 'Phòng có gác', price: 2_000_000, features: ['loft'], nearby: { market: 350 }, createdAt: new Date('2026-01-01') }],
		writeLog: async () => undefined,
		now: () => Date.now(),
		...overrides,
	};
}

afterEach(() => vi.useRealTimers());

describe('AI search orchestration', () => {
	it('returns ranked AI results with a data-derived reason and one log', async () => {
		const writeLog = vi.fn(async () => undefined);
		const result = await runAiSearch({ query: 'Phường Thử Nghiệm dưới 3 triệu gần chợ có gác', page: 1, limit: 20 }, undefined, testDependencies({ writeLog }));
		expect(result.mode).toBe('ai');
		expect((result.results as Array<{ reason: string }>)[0].reason).toContain('Chợ 350 m');
		expect(writeLog).toHaveBeenCalledTimes(1);
		expect(writeLog.mock.calls[0][0]).toMatchObject({ usedAI: true, fallback: false, resultCount: 1 });
	});

	it('retries one malformed LLM result, then falls back after two malformed results', async () => {
		const parse = vi.fn().mockRejectedValueOnce(new SyntaxError('invalid JSON')).mockResolvedValueOnce(criteria);
		const retried = await runAiSearch({ query: 'Phường Thử Nghiệm', page: 1, limit: 20 }, undefined, testDependencies({ parse }));
		expect(parse).toHaveBeenCalledTimes(2);
		expect(retried.mode).toBe('ai');

		const badParse = vi.fn(async () => { throw new SyntaxError('invalid JSON'); });
		const fallback = await runAiSearch({ query: 'Phường Thử Nghiệm dưới 3tr gần chợ có gác', page: 1, limit: 20 }, undefined, testDependencies({ parse: badParse }));
		expect(badParse).toHaveBeenCalledTimes(2);
		expect(fallback).toMatchObject({ mode: 'fallback', message: 'AI tạm thời không khả dụng' });
		expect(fallback.prefilledFilter).toMatchObject({ maxPrice: 3_000_000, amenities: ['market'], features: ['loft'] });
	});

	it('clarifies absent areas and returns within the deadline when parsing hangs', async () => {
		const clarify = await runAiSearch({ query: 'tìm phòng trọ', page: 1, limit: 20 }, undefined, testDependencies({
			parse: async () => ({ ...criteria, areaText: null }),
			resolveArea: async () => ({ mode: 'clarify', question: 'Bạn muốn tìm phòng ở khu vực nào?', options: [] }),
		}));
		expect(clarify.mode).toBe('clarify');

		vi.useFakeTimers();
		const startedAt = Date.now();
		const pending = runAiSearch({ query: 'tìm phòng trọ', page: 1, limit: 20 }, undefined, testDependencies({
			parse: () => new Promise((resolve) => setTimeout(() => resolve(criteria), 10_000)),
		}));
		await vi.advanceTimersByTimeAsync(3500);
		const timeoutResult = await pending;
		expect(timeoutResult.mode).toBe('fallback');
		expect(Number(timeoutResult.durationMs)).toBeLessThan(6000);
		expect(Date.now() - startedAt).toBeLessThan(6000);
	});
});