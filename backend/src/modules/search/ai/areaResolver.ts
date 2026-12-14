import { resolveAreaNamesWithLegacyProvince } from '../../areas/areas.service';
import { suggestAreaNames } from '../../areas/areas.service';
import { normalizeVietnameseText } from '../../../utils/text';

export type AreaResolution =
	| { mode: 'resolved'; areaIds: string[]; areas: Array<{ id: string; name: string }> }
	| { mode: 'clarify'; question: string; options: Array<{ areaId: string; name: string }> };

export async function resolveAreaQuery(query: string | null): Promise<AreaResolution> {
	if (!query?.trim()) return { mode: 'clarify', question: 'Bạn muốn tìm phòng ở khu vực nào?', options: [] };
	const lookup = /^q\.?\s*7$/i.test(query.trim()) ? 'Quận 7' : query;
	const matches = await resolveAreaNamesWithLegacyProvince(lookup);
	const normalized = normalizeVietnameseText(query.trim());
	const exact = matches.filter((area) => normalizeVietnameseText(area.name) === normalized);
	if (exact.length === 1) return { mode: 'resolved', areaIds: [exact[0].id], areas: exact.map(({ id, name }) => ({ id, name })) };
	if (exact.length > 1) {
		return { mode: 'clarify', question: 'Có nhiều khu vực trùng tên. Bạn chọn khu vực nào?', options: exact.map(({ id: areaId, name }) => ({ areaId, name })) };
	}
	if (!matches.length) {
		const suggestions = await suggestAreaNames(query);
		return { mode: 'clarify', question: 'Mình chưa nhận ra khu vực này. Bạn chọn khu vực gần đúng nhé.', options: suggestions.map(({ id: areaId, name }) => ({ areaId, name })) };
	}
	const groups = new Set(matches.map((area) => area.legacyProvince ?? 'unknown'));
	if (groups.size > 1) {
		return { mode: 'clarify', question: 'Tên này xuất hiện ở nhiều khu vực cũ. Bạn chọn khu vực nào?', options: matches.map(({ id: areaId, name }) => ({ areaId, name })) };
	}
	return { mode: 'resolved', areaIds: matches.map(({ id }) => id), areas: matches.map(({ id, name }) => ({ id, name })) };
}
