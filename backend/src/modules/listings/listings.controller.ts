import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as listingsService from './listings.service';

export const listPublic = asyncHandler(async (req, res) => {
	const result = await listingsService.listPublicListings(req.query as never);
	sendSuccess(res, { listings: result.listings }, { meta: result.meta });
});

export const listMap = asyncHandler(async (req, res) => {
	const result = await listingsService.listPublicListings(req.query as never, true);
	const pins = result.listings.map(({ _id, title, price, location, thumbnail }) => ({ _id, title, price, location, thumbnail }));
	sendSuccess(res, { listings: pins }, { meta: result.meta });
});

export const getPublic = asyncHandler(async (req, res) => {
	const viewer = req.user ? { id: req.user.id, role: req.user.role } : undefined;
	sendSuccess(res, { listing: await listingsService.getPublicListing(req.params.id, viewer) });
});

export const listLandlord = asyncHandler(async (req, res) => {
	const result = await listingsService.listLandlordListings(req.user!.id, req.query as never);
	sendSuccess(res, { listings: result.listings }, { meta: result.meta });
});

export const getLandlord = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.getLandlordListing(req.user!.id, req.params.id) });
});

export const createLandlord = asyncHandler(async (req, res) => {
	const listing = await listingsService.createLandlordListing(req.user!.id, req.body);
	sendSuccess(res, { listing }, { status: 201 });
});

export const updateLandlord = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.updateLandlordListing(req.user!.id, req.params.id, req.body) });
});

export const submitLandlord = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.submitLandlordListing(req.user!.id, req.params.id) });
});

export const updateRoomStatus = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.updateLandlordRoomStatus(req.user!.id, req.params.id, req.body.roomStatus) });
});

export const hideLandlord = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.setLandlordListingVisibility(req.user!.id, req.params.id, false) });
});

export const showLandlord = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.setLandlordListingVisibility(req.user!.id, req.params.id, true) });
});

export const deleteLandlord = asyncHandler(async (req, res) => {
	await listingsService.softDeleteLandlordListing(req.user!.id, req.params.id);
	sendSuccess(res, { deleted: true });
});

export const listAdmin = asyncHandler(async (req, res) => {
	const result = await listingsService.listAdminListings(req.query as never);
	sendSuccess(res, { listings: result.listings }, { meta: result.meta });
});

export const getAdmin = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.getAdminListing(req.params.id) });
});

export const approveAdmin = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.approveAdminListing(req.user!.id, req.params.id) });
});

export const rejectAdmin = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.rejectAdminListing(req.user!.id, req.params.id, req.body.reason) });
});

export const lockAdmin = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.lockAdminListing(req.user!.id, req.params.id, req.body.reason) });
});

export const unlockAdmin = asyncHandler(async (req, res) => {
	sendSuccess(res, { listing: await listingsService.unlockAdminListing(req.user!.id, req.params.id) });
});

export const listSimilar = asyncHandler(async (req, res) => {
	const listings = await listingsService.getSimilarListings(req.params.id);
	sendSuccess(res, { listings });
});

export const getDirections = asyncHandler(async (req, res) => {
	const query = req.query as unknown as { fromLat: number; fromLng: number; toListingId?: string; toLat?: number; toLng?: number };
	sendSuccess(res, await listingsService.getDirections(query));
});

export const getListingDirections = asyncHandler(async (req, res) => {
	const query = req.query as unknown as { fromLat: number; fromLng: number };
	sendSuccess(res, await listingsService.getDirections({ ...query, toListingId: req.params.id }));
});
