import type { ClientSession, FilterQuery, Types } from 'mongoose';
import { env } from '../../config/env';
import { ACTIVE_USER_STATUS, ADMIN_ROLE, SELF_REGISTER_ROLES } from '../../constants/roles';
import { AMENITY_MAX_DISTANCE_M } from '../../constants/amenities';
import { FEATURE_CODES } from '../../constants/features';
import { AREA_LEVEL, LISTING_STATUS, LISTING_TRANSITIONS, LOCK_REASON, ROOM_STATUS } from '../../constants/statuses';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { isInsideHcm } from '../../utils/geo';
import { normalizeVietnameseText } from '../../utils/text';
import { withTransaction } from '../../utils/transaction';
import { Area } from '../areas/area.model';
import { computeNearby } from '../amenities/amenities.service';
import { ViewHistory } from '../history/viewHistory.model';
import { createNotification, publishNotification } from '../notifications/notifications.service';
import { User } from '../users/user.model';
import { recordAudit } from '../users/users.service';
import { Listing } from './listing.model';
import type { IListing } from './listing.model';
import { Tenancy } from '../tenancies/tenancy.model';
import type { CreateListingInput, PublicListingQuery } from './listings.validation';

const PUBLIC_LISTING_INDEX = 'status_1_roomStatus_1_deletedAt_1_createdAt_-1';
const PUBLIC_FIELDS = '_id title price area address areaId location images features nearby avgRating reviewCount createdAt';
const LISTING_IMAGE_FOLDER = (ownerId: string) => `vinrent/listings/${ownerId}/`;
const PUBLIC_STATUS = LISTING_STATUS[2];
const INITIAL_STATUS = LISTING_STATUS[0];
const AVAILABLE_STATUS = ROOM_STATUS[0];

type ListingLocation = { type: 'Point'; coordinates: [number, number] };

function toListingSummary(listing: Record<string, unknown>) {
	const images = Array.isArray(listing.images) ? listing.images as Array<{ url: string; publicId: string }> : [];
	return {
		_id: String(listing._id),
		title: listing.title,
		price: listing.price,
		area: listing.area,
		address: listing.address,
		areaId: listing.areaId ? String(listing.areaId) : null,
		location: listing.location,
		thumbnail: images[0]?.url ?? null,
		images,
		features: listing.features ?? [],
		nearby: listing.nearby ?? {},
		avgRating: listing.avgRating ?? 0,
		reviewCount: listing.reviewCount ?? 0,
		createdAt: listing.createdAt,
	};
}

function assertTransition(from: string, to: string): void {
	const allowed = LISTING_TRANSITIONS[from as keyof typeof LISTING_TRANSITIONS] ?? [];
	if (!allowed.includes(to as never)) {
		throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, `Không thể chuyển tin từ ${from} sang ${to}`);
	}
}

async function findOwnedListing(id: string, ownerId: string, session?: ClientSession) {
	let query = Listing.findOne({ _id: id, ownerId, deletedAt: null });
	if (session) query = query.session(session);
	const listing = await query;
	if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
	return listing;
}

async function validateImageOwnership(images: CreateListingInput['images'], ownerId: string): Promise<void> {
	if (!images) return;
	const folder = LISTING_IMAGE_FOLDER(ownerId);
	const invalid = images.find((image) => !image.publicId.startsWith(folder));
	if (invalid) {
		throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Ảnh phải được tải lên thư mục Cloudinary của chủ tin', [
			{ path: 'images.publicId', message: `publicId phải bắt đầu bằng ${folder}` },
		]);
	}
}

async function validateArea(areaId: string): Promise<boolean> {
	const area = await Area.findById(areaId).select('level hidden').lean();
	return Boolean(area && area.level === AREA_LEVEL[1] && !area.hidden);
}

async function validateChangedFields(input: CreateListingInput, ownerId: string): Promise<void> {
	await validateImageOwnership(input.images, ownerId);
	if (input.areaId && !(await validateArea(input.areaId))) {
		throw new AppError(400, ERROR_CODES.AREA_NOT_IN_CATALOG, 'Khu vực không thuộc danh mục phường đang hoạt động', [
			{ path: 'areaId', message: 'Chọn một phường tồn tại và chưa bị ẩn trong danh mục khu vực' },
		]);
	}
	if (input.location && !isInsideHcm(input.location.coordinates[0], input.location.coordinates[1])) {
		throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Vị trí phải nằm trong Thành phố Hồ Chí Minh', [
			{ path: 'location', message: 'Tọa độ nằm ngoài ranh giới TP. Hồ Chí Minh' },
		]);
	}
}

export async function listLandlordListings(ownerId: string, query: { status?: string; page: number; limit: number }) {
	const filter: FilterQuery<IListing> = { ownerId, deletedAt: null };
	if (query.status) filter.status = query.status;
	const skip = (query.page - 1) * query.limit;
	const [listings, total] = await Promise.all([
		Listing.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
		Listing.countDocuments(filter),
	]);
	return { listings, meta: { page: query.page, limit: query.limit, total } };
}

export async function getLandlordListing(ownerId: string, id: string) {
	const listing = await findOwnedListing(id, ownerId);
	return listing.toObject();
}

export async function createLandlordListing(ownerId: string, input: CreateListingInput) {
	await validateImageOwnership(input.images, ownerId);
	const listing = await Listing.create({ ...input, ownerId, status: INITIAL_STATUS });
	return listing.toObject();
}

export async function updateLandlordListing(ownerId: string, id: string, input: CreateListingInput) {
	const listing = await findOwnedListing(id, ownerId);
	if (listing.status === LISTING_STATUS[5]) {
		throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Tin đang bị khóa và không thể chỉnh sửa');
	}
	await validateChangedFields(input, ownerId);

	if (listing.status === PUBLIC_STATUS || listing.status === LISTING_STATUS[4]) {
		const immediateFields = ['title', 'description', 'features', 'area'] as const;
		const revisionFields = ['price', 'address', 'areaId', 'location', 'images'] as const;
		for (const field of immediateFields) {
			if (input[field] !== undefined) listing.set(field, input[field]);
		}
		const changedRevision: Record<string, unknown> = {};
		for (const field of revisionFields) {
			if (input[field] !== undefined) changedRevision[field] = input[field];
		}
		if (Object.keys(changedRevision).length > 0) {
			const currentRevision = listing.pendingRevision
				? { ...listing.pendingRevision, images: listing.pendingRevision.images ?? listing.images }
				: { images: listing.images };
			listing.pendingRevision = { ...currentRevision, ...changedRevision, submittedAt: new Date() };
		}
	} else {
		listing.set(input);
	}
	await listing.save();
	return listing.toObject();
}

function submissionIssues(listing: IListing, hasValidArea: boolean): Array<{ path: string; message: string }> {
	const issues: Array<{ path: string; message: string }> = [];
	if (listing.features.some((feature) => !FEATURE_CODES.includes(feature as (typeof FEATURE_CODES)[number]))) {
		issues.push({ path: 'features', message: 'Đặc điểm phòng phải thuộc danh mục /features' });
	}
	if (!listing.title?.trim()) issues.push({ path: 'title', message: 'Cần nhập tiêu đề tin' });
	if (!listing.description?.trim()) issues.push({ path: 'description', message: 'Cần nhập mô tả tin' });
	if (!listing.price || listing.price <= 0) issues.push({ path: 'price', message: 'Giá thuê phải lớn hơn 0' });
	if (!listing.images?.length) issues.push({ path: 'images', message: 'Cần có ít nhất một ảnh' });
	if (!listing.location) issues.push({ path: 'location', message: 'Cần có tọa độ vị trí' });
	else if (!isInsideHcm(listing.location.coordinates[0], listing.location.coordinates[1])) {
		issues.push({ path: 'location', message: 'Tọa độ phải nằm trong TP. Hồ Chí Minh' });
	}
	if (!listing.areaId) issues.push({ path: 'areaId', message: 'Cần chọn phường trong danh mục khu vực' });
	else if (!hasValidArea) issues.push({ path: 'areaId', message: 'Phường không tồn tại, không phải cấp ward hoặc đã bị ẩn' });
	return issues;
}

async function hasDuplicateListing(listing: IListing & { _id: Types.ObjectId }): Promise<boolean> {
	if (!listing.address || listing.price === undefined) return false;
	const normalizedAddress = normalizeVietnameseText(listing.address);
	const candidates = await Listing.find({
		_id: { $ne: listing._id },
		price: listing.price,
		deletedAt: null,
	}).select('address').lean();
	return candidates.some((candidate) => candidate.address && normalizeVietnameseText(candidate.address) === normalizedAddress);
}

export async function submitLandlordListing(ownerId: string, id: string) {
	const notifications: unknown[] = [];
	const result = await withTransaction(async (session) => {
		const listing = await findOwnedListing(id, ownerId, session);
		assertTransition(listing.status, LISTING_STATUS[1]);
		await validateImageOwnership(listing.images, ownerId);
		const hasValidArea = listing.areaId ? await validateArea(String(listing.areaId)) : false;
		const issues = submissionIssues(listing, hasValidArea);
		if (issues.length) {
			const code = listing.areaId && !hasValidArea ? ERROR_CODES.AREA_NOT_IN_CATALOG : ERROR_CODES.VALIDATION_ERROR;
			throw new AppError(400, code, 'Tin đăng chưa đủ điều kiện gửi duyệt', issues);
		}

		listing.possibleDuplicate = await hasDuplicateListing(listing);
		listing.status = LISTING_STATUS[1];
		await listing.save({ session });

		const admins = await User.find({ role: ADMIN_ROLE, status: ACTIVE_USER_STATUS }).select('_id').session(session).lean();
		for (const admin of admins) {
			notifications.push(await createNotification({ userId: admin._id, type: 'listing_submitted', refType: 'listing', refId: listing._id, session }));
		}
		return listing.toObject();
	});
	await Promise.all(notifications.map(publishNotification));
	return result;
}

export async function updateLandlordRoomStatus(ownerId: string, id: string, roomStatus: string) {
	const listing = await findOwnedListing(id, ownerId);
	if (listing.status === LISTING_STATUS[5]) {
		throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Tin đang bị khóa và không thể thay đổi tình trạng phòng');
	}
	listing.roomStatus = roomStatus as (typeof ROOM_STATUS)[number];
	await listing.save();
	return listing.toObject();
}

export async function setLandlordListingVisibility(ownerId: string, id: string, visible: boolean) {
	const listing = await findOwnedListing(id, ownerId);
	const nextStatus = visible ? PUBLIC_STATUS : LISTING_STATUS[4];
	assertTransition(listing.status, nextStatus);
	listing.status = nextStatus;
	await listing.save();
	return listing.toObject();
}

export async function softDeleteLandlordListing(ownerId: string, id: string): Promise<void> {
	const listing = await findOwnedListing(id, ownerId);
	listing.deletedAt = new Date();
	await listing.save();
}

export function buildPublicListingBaseFilter(input: Pick<PublicListingQuery, 'areaId' | 'minPrice' | 'maxPrice'>) {
	const base: Record<string, unknown> = {
		status: PUBLIC_STATUS,
		roomStatus: AVAILABLE_STATUS,
		deletedAt: null,
	};
	if (input.areaId.length === 1) base.areaId = input.areaId[0];
	else if (input.areaId.length > 1) base.areaId = { $in: input.areaId };
	if (input.minPrice !== undefined || input.maxPrice !== undefined) {
		base.price = {
			...(input.minPrice !== undefined ? { $gte: input.minPrice } : {}),
			...(input.maxPrice !== undefined ? { $lte: input.maxPrice } : {}),
		};
	}
	return base;
}

function buildPublicFilters(query: PublicListingQuery) {
	const base = buildPublicListingBaseFilter(query);
	if (query.minArea !== undefined || query.maxArea !== undefined) {
		base.area = {
			...(query.minArea !== undefined ? { $gte: query.minArea } : {}),
			...(query.maxArea !== undefined ? { $lte: query.maxArea } : {}),
		};
	}
	if (query.features.length) base.features = { $all: query.features };
	for (const code of query.amenities) base[`nearby.${code}`] = { $lte: AMENITY_MAX_DISTANCE_M };
	return base;
}

function applyRadiusFilter(filter: Record<string, unknown>, query: PublicListingQuery): void {
	if (query.lat === undefined || query.lng === undefined || query.radius === undefined) return;
	filter.location = {
		$geoWithin: {
			$centerSphere: [[query.lng, query.lat], query.radius / 6_371_000],
		},
	};
}

export async function listPublicListings(query: PublicListingQuery, mapLimit = false) {
	const filter = buildPublicFilters(query);
	const countFilter = { ...filter };
	applyRadiusFilter(filter, query);
	applyRadiusFilter(countFilter, query);

	const useDistance = query.sort === 'distance' && query.lat !== undefined && query.lng !== undefined;
	if (useDistance) {
		const maxDistance = query.radius;
		filter.location = {
			$near: {
				$geometry: { type: 'Point', coordinates: [query.lng!, query.lat!] },
				...(maxDistance !== undefined ? { $maxDistance: maxDistance } : {}),
			},
		};
		delete countFilter.location;
		applyRadiusFilter(countFilter, query);
	}

	const skip = (query.page - 1) * query.limit;
	let listingQuery = Listing.find(filter).select(PUBLIC_FIELDS).skip(skip).limit(mapLimit ? Math.min(query.limit, 500) : query.limit);
	if (useDistance) {
		// $near returns documents in ascending distance order.
	} else if (query.sort === 'price') {
		listingQuery = listingQuery.sort({ price: 1, _id: 1 });
	} else if (query.sort === '-price') {
		listingQuery = listingQuery.sort({ price: -1, _id: -1 });
	} else {
		listingQuery = listingQuery.sort({ createdAt: -1, _id: -1 });
	}
	if (!filter.location) listingQuery = listingQuery.hint(PUBLIC_LISTING_INDEX);

	const [listings, total] = await Promise.all([listingQuery.lean(), Listing.countDocuments(countFilter)]);
	return {
		listings: listings.map((listing) => toListingSummary(listing as unknown as Record<string, unknown>)),
		meta: { page: query.page, limit: Math.min(query.limit, mapLimit ? 500 : 50), total },
	};
}

export async function getPublicListing(id: string, viewer?: { id: string; role: string }) {
	let listing = await Listing.findOne({ _id: id, deletedAt: null }).select('-__v').lean();
	if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');

	let activeTenancy: { _id: string; respondedAt?: Date } | null = null;
	if (viewer?.role === 'renter') {
		const tenancy = await Tenancy.findOne({ listingId: id, renterId: viewer.id, status: 'active' }).select('_id respondedAt').lean();
		if (tenancy) activeTenancy = { _id: String(tenancy._id), ...(tenancy.respondedAt ? { respondedAt: tenancy.respondedAt } : {}) };
	}

	if (listing.status !== PUBLIC_STATUS && !activeTenancy) {
		throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
	}

	const populated = await Listing.findById(listing._id)
		.select('-__v')
		.populate({ path: 'ownerId', select: viewer ? 'name phone' : 'name' })
		.lean();
	if (!populated) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');

	const owner = populated.ownerId as unknown as { name?: string; phone?: string };
	const { ownerId: _ownerId, ...fields } = populated;
	if (viewer?.role === SELF_REGISTER_ROLES[0]) {
		try {
			await ViewHistory.updateOne(
				{ userId: viewer.id, listingId: populated._id },
				{ $set: { viewedAt: new Date() }, $setOnInsert: { userId: viewer.id, listingId: populated._id } },
				{ upsert: true },
			);
		} catch {
			// History is best-effort and must not break public listing details.
		}
	}
	return {
		...fields,
		_id: String(populated._id),
		ownerId: typeof _ownerId === 'object' && _ownerId && '_id' in _ownerId
			? String((_ownerId as { _id: unknown })._id)
			: String(_ownerId),
		owner: { name: owner?.name ?? null, ...(viewer ? { phone: owner?.phone ?? null } : {}) },
		...(activeTenancy ? { activeTenancy } : {}),
	};
}

export async function listAdminListings(query: {
	status?: string;
	hasRevision?: boolean;
	possibleDuplicate?: boolean;
	page: number;
	limit: number;
}) {
	const filter: FilterQuery<IListing> = { deletedAt: null };
	if (query.status) filter.status = query.status;
	if (query.hasRevision !== undefined) filter.pendingRevision = query.hasRevision ? { $exists: true } : { $exists: false };
	if (query.possibleDuplicate !== undefined) filter.possibleDuplicate = query.possibleDuplicate;
	const skip = (query.page - 1) * query.limit;
	const [listings, total] = await Promise.all([
		Listing.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
		Listing.countDocuments(filter),
	]);
	return { listings, meta: { page: query.page, limit: query.limit, total } };
}

export async function getAdminListing(id: string) {
	const listing = await Listing.findOne({ _id: id, deletedAt: null }).lean();
	if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
	return listing;
}

export async function approveAdminListing(actorId: string, id: string) {
	let notification: unknown;
	const result = await withTransaction(async (session) => {
		const listing = await Listing.findOne({ _id: id, deletedAt: null }).session(session);
		if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
		const isRevision = listing.status === PUBLIC_STATUS && Boolean(listing.pendingRevision);
		if (listing.status !== LISTING_STATUS[1] && !isRevision) {
			throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Chỉ duyệt được tin đang chờ hoặc bản sửa của tin đã duyệt');
		}
		const previous = { status: listing.status, pendingRevision: listing.pendingRevision ?? null };
		if (isRevision && listing.pendingRevision) {
			const revision = listing.pendingRevision;
			for (const field of ['price', 'address', 'areaId', 'location', 'images'] as const) {
				if (revision[field] !== undefined) listing.set(field, revision[field]);
			}
			listing.set('pendingRevision', undefined);
		}
		if (!listing.location) throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Tin không có tọa độ để tính tiện ích lân cận');
		listing.set('nearby', await computeNearby(listing.location as ListingLocation));
		listing.status = PUBLIC_STATUS;
		listing.rejectReason = undefined;
		listing.lockReason = undefined;
		await listing.save({ session });
		notification = await createNotification({ userId: listing.ownerId, type: 'listing_approved', refType: 'listing', refId: listing._id, session });
		await recordAudit(session, {
			actorId,
			action: isRevision ? 'approve_listing_revision' : 'approve_listing',
			targetType: 'listing',
			targetId: listing._id,
			reason: isRevision ? 'Duyệt bản sửa tin đăng' : 'Duyệt tin đăng',
			before: previous,
			after: { status: listing.status, pendingRevision: null },
		});
		return listing.toObject();
	});
	if (notification) await publishNotification(notification);
	return result;
}

export async function rejectAdminListing(actorId: string, id: string, reason: string) {
	let notification: unknown;
	const result = await withTransaction(async (session) => {
		const listing = await Listing.findOne({ _id: id, deletedAt: null }).session(session);
		if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
		const isRevision = listing.status === PUBLIC_STATUS && Boolean(listing.pendingRevision);
		if (listing.status !== LISTING_STATUS[1] && !isRevision) {
			throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Chỉ từ chối được tin đang chờ hoặc bản sửa của tin đã duyệt');
		}
		const before = { status: listing.status, pendingRevision: listing.pendingRevision ?? null };
		if (isRevision) listing.set('pendingRevision', undefined);
		else {
			listing.status = LISTING_STATUS[3];
			listing.rejectReason = reason;
		}
		await listing.save({ session });
		notification = await createNotification({
			userId: listing.ownerId,
			type: isRevision ? 'listing_revision_rejected' : 'listing_rejected',
			refType: 'listing',
			refId: listing._id,
			session,
		});
		await recordAudit(session, {
			actorId,
			action: isRevision ? 'reject_listing_revision' : 'reject_listing',
			targetType: 'listing',
			targetId: listing._id,
			reason,
			before,
			after: { status: listing.status, pendingRevision: null, rejectReason: listing.rejectReason ?? null },
		});
		return listing.toObject();
	});
	if (notification) await publishNotification(notification);
	return result;
}

export async function lockAdminListing(actorId: string, id: string, reason: string) {
	return withTransaction(async (session) => {
		const listing = await Listing.findOne({ _id: id, deletedAt: null }).session(session);
		if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
		assertTransition(listing.status, LISTING_STATUS[5]);
		const before = { status: listing.status, lockReason: listing.lockReason ?? null };
		listing.status = LISTING_STATUS[5];
		listing.lockReason = LOCK_REASON[0];
		await listing.save({ session });
		await recordAudit(session, {
			actorId, action: 'lock_listing', targetType: 'listing', targetId: listing._id, reason, before,
			after: { status: listing.status, lockReason: listing.lockReason },
		});
		return listing.toObject();
	});
}

export async function unlockAdminListing(actorId: string, id: string) {
	return withTransaction(async (session) => {
		const listing = await Listing.findOne({ _id: id, deletedAt: null }).session(session);
		if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
		assertTransition(listing.status, LISTING_STATUS[4]);
		const before = { status: listing.status, lockReason: listing.lockReason ?? null };
		listing.status = LISTING_STATUS[4];
		listing.lockReason = undefined;
		await listing.save({ session });
		await recordAudit(session, {
			actorId, action: 'unlock_listing', targetType: 'listing', targetId: listing._id,
			reason: 'Mở khóa tin đăng sau khi admin xem xét', before,
			after: { status: listing.status, lockReason: null },
		});
		return listing.toObject();
	});
}

export async function getSimilarListings(id: string) {
	const listing = await Listing.findOne({ _id: id, status: PUBLIC_STATUS, deletedAt: null })
		.select('_id areaId price')
		.lean();
	if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
	if (!listing.areaId || typeof listing.price !== 'number') return [];

	const minPrice = listing.price * 0.8;
	const maxPrice = listing.price * 1.2;
	const candidates = await Listing.find({
		_id: { $ne: listing._id },
		status: PUBLIC_STATUS,
		roomStatus: AVAILABLE_STATUS,
		deletedAt: null,
		areaId: listing.areaId,
		price: { $gte: minPrice, $lte: maxPrice },
	})
		.select(PUBLIC_FIELDS)
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();

	return candidates
		.sort((a, b) => {
			const priceDiff = Math.abs((a.price ?? 0) - listing.price!) - Math.abs((b.price ?? 0) - listing.price!);
			if (priceDiff !== 0) return priceDiff;
			return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
		})
		.slice(0, 4)
		.map((item) => toListingSummary(item as unknown as Record<string, unknown>));
}

export async function getDirections(input: { fromLat: number; fromLng: number; toListingId?: string; toLat?: number; toLng?: number }) {
	let toLat = input.toLat;
	let toLng = input.toLng;
	if (input.toListingId) {
		const listing = await Listing.findOne({ _id: input.toListingId, status: PUBLIC_STATUS, deletedAt: null }).select('location').lean();
		if (!listing?.location?.coordinates) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tọa độ tin đăng');
		toLng = listing.location.coordinates[0];
		toLat = listing.location.coordinates[1];
	}
	if (toLat === undefined || toLng === undefined) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Thiếu tọa độ đích');

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), env.DIRECTIONS_TIMEOUT_MS);
	try {
		const url = `${env.OSRM_URL.replace(/\/$/, '')}/route/v1/driving/${input.fromLng},${input.fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
		const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
		if (!response.ok) throw new Error(`OSRM_HTTP_${response.status}`);
		const payload = await response.json() as { code?: string; routes?: Array<{ geometry?: { type: 'LineString'; coordinates: [number, number][] }; distance?: number; duration?: number }> };
		if (payload.code !== 'Ok' || !payload.routes?.[0]) throw new Error('OSRM_NO_ROUTE');
		const route = payload.routes[0];
		return {
			geometry: route.geometry,
			distance: route.distance ?? 0,
			duration: route.duration ?? 0,
			googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${toLat},${toLng}`,
		};
	} catch (error) {
		if (error instanceof Error && error.name === 'AbortError') {
			throw new AppError(504, ERROR_CODES.DIRECTIONS_UNAVAILABLE, 'Dịch vụ chỉ đường quá thời gian chờ');
		}
		throw new AppError(502, ERROR_CODES.DIRECTIONS_UNAVAILABLE, 'Dịch vụ chỉ đường tạm thời không khả dụng');
	} finally {
		clearTimeout(timer);
	}
}
