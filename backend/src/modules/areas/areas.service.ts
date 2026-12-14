import type { FilterQuery, Types } from 'mongoose';
import { AREA_LEVEL, AREA_TYPE, type AreaType } from '../../constants/statuses';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { normalizeVietnameseText } from '../../utils/text';
import { withTransaction } from '../../utils/transaction';
import { AuditLog } from '../audit/auditLog.model';
import { Listing } from '../listings/listing.model';
import { Area, type IArea } from './area.model';
import type { CreateAreaInput, ListAreasInput, UpdateAreaInput } from './areas.validation';

type AreaRecord = {
	_id: Types.ObjectId;
	code?: string | null;
	name: string;
	level: string;
	type?: string;
	parentId?: Types.ObjectId | null;
	legacyProvince?: string | null;
};

function toAreaResponse(area: AreaRecord) {
	const fallbackType: AreaType = area.level === AREA_LEVEL[0] ? AREA_TYPE[0] : AREA_TYPE[1];
	return {
		id: String(area._id),
		code: area.code ?? null,
		name: area.name,
		type: area.type ?? fallbackType,
		parentId: area.parentId ? String(area.parentId) : null,
	};
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function searchFilter(query?: string) {
	if (!query) return undefined;
	const normalized = normalizeVietnameseText(query);
	return { $regex: escapeRegExp(normalized) };
}

export async function listAreas(query: ListAreasInput) {
	const filter: FilterQuery<IArea> = { hidden: false };
	if (query.level) filter.level = query.level;
	if (query.parentId) filter.parentId = query.parentId;
	if (query.type) filter.type = query.type;
	const q = searchFilter(query.q);
	if (q) filter.searchText = q;

	const [areas, total] = await Promise.all([
		Area.find(filter)
			.select('_id code name level type parentId')
			.sort({ name: 1 })
			.skip((query.page - 1) * query.limit)
			.limit(query.limit)
			.lean(),
		Area.countDocuments(filter),
	]);

	return { areas: areas.map((area) => toAreaResponse(area)), total };
}

/** Resolve a typed or legacy name to all matching current ward-level areas. */
async function findAreaNameMatches(query: string) {
	const q = searchFilter(query.trim());
	if (!q) return [];

	return Area.find({ level: AREA_LEVEL[1], hidden: false, searchText: q })
		.select('_id code name level type parentId legacyProvince')
		.sort({ name: 1 })
		.lean();
}

export async function resolveAreaNames(query: string) {
	const areas = await findAreaNameMatches(query);
	return areas.map((area) => toAreaResponse(area));
}

export async function resolveAreaNamesWithLegacyProvince(query: string) {
	const areas = await findAreaNameMatches(query);
	return areas.map((area) => ({ ...toAreaResponse(area), legacyProvince: area.legacyProvince ?? null }));
}

export async function suggestAreaNames(query: string, limit = 5) {
	const normalized = normalizeVietnameseText(query.trim());
	if (!normalized) return [];
	const areas = await Area.find({ level: AREA_LEVEL[1], hidden: false })
		.select('_id code name level type parentId legacyProvince aliases')
		.lean();
	const candidates = areas.map((area) => ({
		area,
		score: Math.min(...[area.name, ...(area.aliases ?? [])].map((name) => {
			const candidate = normalizeVietnameseText(name);
			if (candidate.includes(normalized) || normalized.includes(candidate)) return 0;
			const row = Array.from({ length: normalized.length + 1 }, (_, index) => index);
			for (let i = 1; i <= candidate.length; i += 1) {
				let diagonal = row[0];
				row[0] = i;
				for (let j = 1; j <= normalized.length; j += 1) {
					const previous = row[j];
					row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + Number(candidate[i - 1] !== normalized[j - 1]));
					diagonal = previous;
				}
			}
			return row[normalized.length];
		})),
	}));
	return candidates.filter(({ score }) => score <= Math.max(2, Math.floor(normalized.length / 3)))
		.sort((left, right) => left.score - right.score || left.area.name.localeCompare(right.area.name))
		.slice(0, limit)
		.map(({ area }) => toAreaResponse(area));
}

export async function createArea(input: CreateAreaInput, actorId: string) {
	return withTransaction(async (session) => {
		let parentId: Types.ObjectId | null = null;
		if (input.parentId) {
			const parent = await Area.findById(input.parentId).session(session);
			if (!parent) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy khu vực cha');
			parentId = parent._id;
		}

		const type: AreaType = input.type ?? (input.level === AREA_LEVEL[0] ? AREA_TYPE[0] : AREA_TYPE[1]);
		const area = new Area({
			code: input.code,
			name: input.name,
			aliases: input.aliases,
			level: input.level,
			type,
			parentId,
			legacyProvince: input.legacyProvince,
			hidden: false,
		});
		await area.save({ session });
		await new AuditLog({
			actorId,
			action: 'create_area',
			targetType: 'area',
			targetId: area._id,
			detail: { code: area.code, name: area.name },
		}).save({ session });
		return toAreaResponse(area);
	});
}

export async function updateArea(id: string, input: UpdateAreaInput, actorId: string) {
	return withTransaction(async (session) => {
		const area = await Area.findById(id).session(session);
		if (!area) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy khu vực');

		const before = { name: area.name, aliases: area.aliases };
		if (input.name !== undefined) area.name = input.name;
		if (input.aliases !== undefined) area.aliases = input.aliases;
		await area.save({ session });
		await new AuditLog({
			actorId,
			action: 'update_area',
			targetType: 'area',
			targetId: area._id,
			detail: { before, after: { name: area.name, aliases: area.aliases } },
		}).save({ session });
		return toAreaResponse(area);
	});
}

export async function setAreaHidden(id: string, hidden: boolean, actorId: string) {
	return withTransaction(async (session) => {
		const area = await Area.findById(id).session(session);
		if (!area) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy khu vực');

		if (hidden && (await Listing.countDocuments({ areaId: area._id }).session(session)) > 0) {
			throw new AppError(409, ERROR_CODES.AREA_IN_USE, 'Không thể ẩn khu vực đang được tin đăng sử dụng');
		}

		const previousHidden = area.hidden;
		area.hidden = hidden;
		await area.save({ session });
		await new AuditLog({
			actorId,
			action: 'set_area_hidden',
			targetType: 'area',
			targetId: area._id,
			detail: { before: previousHidden, after: hidden },
		}).save({ session });
		return toAreaResponse(area);
	});
}
