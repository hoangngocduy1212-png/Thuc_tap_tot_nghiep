import type { FilterQuery, Types } from 'mongoose';
import { AMENITY_MAX_DISTANCE_M } from '../../constants/amenities';
import { AMENITY_SOURCE } from '../../constants/statuses';
import { ADMIN_ROLE } from '../../constants/roles';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { withTransaction } from '../../utils/transaction';
import { AuditLog } from '../audit/auditLog.model';
import { Amenity } from './amenity.model';
import { AmenityType } from './amenityType.model';
import type {
	CreateAmenityInput,
	CreateAmenityTypeInput,
	ListAmenitiesInput,
	UpdateAmenityTypeInput,
} from './amenities.validation';
import type { IAmenity } from './amenity.model';

export interface GeoPointInput {
	type: 'Point';
	coordinates: [number, number];
}

function toAmenityTypeResponse(type: { _id: Types.ObjectId; code: string; name: string; hidden: boolean }) {
	return { id: String(type._id), code: type.code, name: type.name, hidden: type.hidden };
}

function toAmenityResponse(amenity: {
	_id: Types.ObjectId;
	typeId: Types.ObjectId;
	name?: string | null;
	location: { type: string; coordinates: number[] };
	source: string;
	hidden?: boolean;
}) {
	return {
		id: String(amenity._id),
		typeId: String(amenity.typeId),
		name: amenity.name ?? null,
		location: amenity.location,
		source: amenity.source,
		hidden: amenity.hidden ?? false,
	};
}

function isDuplicateKeyError(error: unknown): boolean {
	return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export async function listAmenityTypes() {
	const types = await AmenityType.find({ hidden: false }).select('_id code name hidden').sort({ name: 1 }).lean();
	return types.map((type) => toAmenityTypeResponse(type));
}

export async function createAmenityType(input: CreateAmenityTypeInput, actorId: string) {
	try {
		return await withTransaction(async (session) => {
			const type = new AmenityType({ code: input.code, name: input.name, hidden: false });
			await type.save({ session });
			await new AuditLog({
				actorId,
				action: 'create_amenity_type',
				targetType: 'amenityType',
				targetId: type._id,
				detail: { reason: 'Tạo loại tiện ích', before: null, after: { code: type.code, name: type.name } },
			}).save({ session });
			return toAmenityTypeResponse(type);
		});
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			throw new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'Mã loại tiện ích đã tồn tại');
		}
		throw error;
	}
}

export async function updateAmenityType(id: string, input: UpdateAmenityTypeInput, actorId: string) {
	return withTransaction(async (session) => {
		const type = await AmenityType.findById(id).session(session);
		if (!type) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy loại tiện ích');

		const before = { name: type.name };
		type.name = input.name;
		await type.save({ session });
		await new AuditLog({
			actorId,
			action: 'update_amenity_type',
			targetType: 'amenityType',
			targetId: type._id,
			detail: { reason: 'Cập nhật loại tiện ích', before, after: { name: type.name } },
		}).save({ session });
		return toAmenityTypeResponse(type);
	});
}

export async function setAmenityTypeHidden(id: string, hidden: boolean, actorId: string) {
	return withTransaction(async (session) => {
		const type = await AmenityType.findById(id).session(session);
		if (!type) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy loại tiện ích');

		const before = { hidden: type.hidden };
		type.hidden = hidden;
		await type.save({ session });
		await new AuditLog({
			actorId,
			action: 'set_amenity_type_hidden',
			targetType: 'amenityType',
			targetId: type._id,
			detail: { reason: hidden ? 'Ẩn loại tiện ích' : 'Hiện loại tiện ích', before, after: { hidden } },
		}).save({ session });
		return toAmenityTypeResponse(type);
	});
}

export async function listAmenities(query: ListAmenitiesInput) {
	const filter: FilterQuery<IAmenity> = { hidden: false };
	if (query.typeId) filter.typeId = query.typeId;
	if (query.bbox) {
		const [minLng, minLat, maxLng, maxLat] = query.bbox;
		filter.location = {
			$geoWithin: { $box: [[minLng, minLat], [maxLng, maxLat]] },
		} as never;
	}

	const amenities = await Amenity.find(filter)
		.select('_id typeId name location source hidden')
		.limit(query.limit)
		.lean();
	return amenities.map((amenity) => toAmenityResponse(amenity));
}

export async function createAmenity(input: CreateAmenityInput, actorId: string) {
	return withTransaction(async (session) => {
		const type = await AmenityType.findById(input.typeId).session(session);
		if (!type) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy loại tiện ích');

		const amenity = new Amenity({
			typeId: type._id,
			name: input.name ?? undefined,
			location: input.location,
			source: AMENITY_SOURCE[1],
			hidden: false,
		});
		await amenity.save({ session });
		await new AuditLog({
			actorId,
			action: 'create_amenity',
			targetType: 'amenity',
			targetId: amenity._id,
			detail: {
				reason: 'Admin ghim điểm tiện ích',
				before: null,
				after: { typeId: type._id, name: amenity.name ?? null, location: amenity.location },
			},
		}).save({ session });
		return toAmenityResponse(amenity);
	});
}

export async function setAmenityHidden(id: string, hidden: boolean, actorId: string) {
	return withTransaction(async (session) => {
		const amenity = await Amenity.findById(id).session(session);
		if (!amenity) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tiện ích');

		const before = { hidden: amenity.hidden };
		amenity.hidden = hidden;
		await amenity.save({ session });
		await new AuditLog({
			actorId,
			action: 'set_amenity_hidden',
			targetType: 'amenity',
			targetId: amenity._id,
			detail: {
				reason: hidden ? 'Ẩn điểm tiện ích' : 'Hiện điểm tiện ích',
				before,
				after: { hidden },
			},
		}).save({ session });
		return toAmenityResponse(amenity);
	});
}

export async function computeNearby(location: GeoPointInput): Promise<Record<string, number>> {
	const nearby = await Amenity.aggregate<{ code: string; distanceM: number }>([
		{
			$geoNear: {
				near: location,
				distanceField: 'distanceM',
				maxDistance: AMENITY_MAX_DISTANCE_M,
				spherical: true,
				key: 'location',
				query: { hidden: false },
			},
		},
		{
			$lookup: {
				from: AmenityType.collection.name,
				localField: 'typeId',
				foreignField: '_id',
				as: 'amenityType',
			},
		},
		{ $unwind: '$amenityType' },
		{ $match: { 'amenityType.hidden': false } },
		{ $group: { _id: '$amenityType.code', distanceM: { $min: '$distanceM' } } },
		{ $project: { _id: 0, code: '$_id', distanceM: 1 } },
	]);

	return Object.fromEntries(nearby.map((item) => [item.code, item.distanceM]));
}
