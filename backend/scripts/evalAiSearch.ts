import 'dotenv/config';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { env } from '../src/config/env';
import { connectDB, disconnectDB } from '../src/config/db';
import { resolveAreaQuery } from '../src/modules/search/ai/areaResolver';
import { requestCriteria } from '../src/modules/search/ai/llmClient';
import type { SearchCriteria } from '../src/modules/search/ai/criteriaValidator';
import { normalizeVietnameseText } from '../src/utils/text';
import { ZodError } from 'zod';

type EvaluationCase = {
	query: string;
	expected: SearchCriteria;
	expectedMode: 'ai' | 'clarify';
};

function normalizedList(values: string[]) {
	return [...values].sort();
}

function criteriaMatches(expected: SearchCriteria, actual: SearchCriteria) {
	return normalizeVietnameseText(expected.areaText ?? '') === normalizeVietnameseText(actual.areaText ?? '')
		&& expected.minPrice === actual.minPrice
		&& expected.maxPrice === actual.maxPrice
		&& JSON.stringify(normalizedList(expected.amenities)) === JSON.stringify(normalizedList(actual.amenities))
		&& JSON.stringify(normalizedList(expected.features)) === JSON.stringify(normalizedList(actual.features));
}

function percentile95(values: number[]) {
	if (!values.length) return 0;
	const ordered = [...values].sort((left, right) => left - right);
	return ordered[Math.max(0, Math.ceil(ordered.length * 0.95) - 1)];
}

const sleep = (milliseconds: number) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

export async function evaluateAiSearch() {
	const testsetPath = resolve(process.cwd(), 'scripts/data/ai-testset.json');
	const reportPath = resolve(process.cwd(), 'scripts/data/ai-eval-report.json');
	const testset = JSON.parse(await readFile(testsetPath, 'utf8')) as { cases: EvaluationCase[] };
	if (testset.cases.length !== 50) throw new Error(`Expected exactly 50 cases, found ${testset.cases.length}`);
	await mkdir(dirname(reportPath), { recursive: true });
	if (!env.LLM_API_KEY) {
		const report = { status: 'skipped', reason: 'LLM_API_KEY is not configured', total: testset.cases.length };
		await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
		console.log('[eval:ai] Skipped: LLM_API_KEY is not configured.');
		return report;
	}

	await connectDB();
	const durations: number[] = [];
	const failures: Array<Record<string, unknown>> = [];
	let correct = 0;
	try {
		for (let index = 0; index < testset.cases.length; index += 1) {
			const testCase = testset.cases[index];
			const started = performance.now();
			let actual: SearchCriteria | null = null;
			let actualMode: 'ai' | 'clarify' | 'error' = 'error';
			try {
				for (let attempt = 0; ; attempt += 1) {
					try {
						actual = await requestCriteria(testCase.query, env.LLM_TIMEOUT_MS);
						break;
					} catch (error) {
						if (attempt === 0 && (error instanceof SyntaxError || error instanceof ZodError)) continue;
						throw error;
					}
				}
				const area = await resolveAreaQuery(actual.areaText);
				actualMode = area.mode === 'resolved' ? 'ai' : 'clarify';
			} catch {
				actualMode = 'error';
			}
			const durationMs = Math.round(performance.now() - started);
			durations.push(durationMs);
			const passed = actual !== null && actualMode === testCase.expectedMode && criteriaMatches(testCase.expected, actual);
			if (passed) correct += 1;
			else failures.push({ index: index + 1, query: testCase.query, expected: { ...testCase.expected, expectedMode: testCase.expectedMode }, actual: actual ? { ...actual, expectedMode: actualMode } : { expectedMode: actualMode }, durationMs });
			console.log(`[eval:ai] ${index + 1}/50 ${passed ? 'PASS' : 'FAIL'} ${durationMs}ms`);
			if (index < testset.cases.length - 1) await sleep(6500);
		}
	} finally {
		await disconnectDB();
	}

	const report = {
		status: 'completed', total: testset.cases.length, correct,
		accuracy: Number((correct / testset.cases.length).toFixed(4)), targetAccuracy: 0.85,
		targetMet: correct >= 43, averageDurationMs: Math.round(durations.reduce((sum, duration) => sum + duration, 0) / durations.length),
		p95DurationMs: percentile95(durations), failures, generatedAt: new Date().toISOString(),
	};
	await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
	console.log(`[eval:ai] Accuracy ${correct}/50 (${(correct / testset.cases.length * 100).toFixed(1)}%); mean ${report.averageDurationMs}ms; p95 ${report.p95DurationMs}ms.`);
	return report;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/evalAiSearch.ts')) {
	evaluateAiSearch().catch(async () => {
		console.error('[eval:ai] Failed; provider credentials and response bodies were not logged.');
		try { await disconnectDB(); } catch { }
		process.exitCode = 1;
	});
}