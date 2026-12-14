import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as savedService from './saved.service';

export const listMine = asyncHandler(async (req, res) => {
	sendSuccess(res, await savedService.listSavedListings(req.user!.id));
});

export const save = asyncHandler(async (req, res) => {
	sendSuccess(res, await savedService.saveListing(req.user!.id, req.params.listingId));
});

export const remove = asyncHandler(async (req, res) => {
	sendSuccess(res, await savedService.unsaveListing(req.user!.id, req.params.listingId));
});
