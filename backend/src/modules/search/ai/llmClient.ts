import { env } from '../../../config/env';
import { FEATURE_CODES } from '../../../constants/features';
import { AMENITY_TYPE_DEFINITIONS } from '../../../constants/amenities';
import { buildSystemPrompt, buildUserData } from './promptBuilder';
import { validateLlmCriteria, type SearchCriteria } from './criteriaValidator';

function outputSchema(provider: 'gemini' | 'openai') {
	const stringType = provider === 'gemini' ? 'STRING' : 'string';
	const numberType = provider === 'gemini' ? 'INTEGER' : 'integer';
	const arrayType = provider === 'gemini' ? 'ARRAY' : 'array';
	const objectType = provider === 'gemini' ? 'OBJECT' : 'object';
	const nullableString = provider === 'gemini' ? { type: stringType, nullable: true } : { type: ['string', 'null'] };
	const nullableNumber = provider === 'gemini' ? { type: numberType, nullable: true } : { type: ['integer', 'null'] };
	return {
		type: objectType,
		properties: {
			areaText: nullableString,
			minPrice: nullableNumber,
			maxPrice: nullableNumber,
			amenities: { type: arrayType, items: { type: stringType, enum: AMENITY_TYPE_DEFINITIONS.map(({ code }) => code) } },
			features: { type: arrayType, items: { type: stringType, enum: [...FEATURE_CODES] } },
		},
		required: ['areaText', 'minPrice', 'maxPrice', 'amenities', 'features'],
		...(provider === 'openai' ? { additionalProperties: false } : {}),
	};
}

function textFromResponse(provider: 'gemini' | 'openai', body: unknown): string {
	if (!body || typeof body !== 'object') throw new Error('Empty LLM response');
	const response = body as Record<string, unknown>;
	if (provider === 'openai') {
		if (typeof response.output_text === 'string') return response.output_text;
		const output = response.output as Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> | undefined;
		const text = output?.flatMap((item) => item.content ?? []).find((item) => item.type === 'output_text')?.text;
		if (text) return text;
		throw new Error('No structured text in LLM response');
	}
	const candidates = response.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
	const text = candidates?.[0]?.content?.parts?.find((part) => typeof part.text === 'string')?.text;
	if (!text) throw new Error('No structured text in LLM response');
	return text;
}

export async function requestCriteria(query: string, timeoutMs: number): Promise<SearchCriteria> {
	if (!env.LLM_API_KEY) throw new Error('LLM provider is not configured');
	const provider = env.LLM_PROVIDER;
	const model = env.LLM_MODEL || (provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-6-luna');
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
	try {
		const schema = outputSchema(provider);
		const url = provider === 'gemini'
			? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
			: 'https://api.openai.com/v1/responses';
		const headers: Record<string, string> = { 'content-type': 'application/json' };
		if (provider === 'gemini') headers['x-goog-api-key'] = env.LLM_API_KEY;
		else headers.authorization = `Bearer ${env.LLM_API_KEY}`;
		const body = provider === 'gemini'
			? {
				systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
				contents: [{ role: 'user', parts: [{ text: buildUserData(query) }] }],
				generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
			}
			: {
				model,
				input: [
					{ role: 'system', content: buildSystemPrompt() },
					{ role: 'user', content: buildUserData(query) },
				],
				text: { format: { type: 'json_schema', name: 'rental_search_criteria', strict: true, schema } },
			};
		const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
		if (!response.ok) throw new Error('LLM provider request failed');
		const text = textFromResponse(provider, await response.json());
		return validateLlmCriteria(JSON.parse(text) as unknown);
	} finally {
		clearTimeout(timer);
	}
}
