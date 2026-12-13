import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as amenitiesService from './amenities.service';
import type { ListAmenitiesInput } from './amenities.validation';

export const listAmenityTypes = asyncHandler(async (_req, res) => {
	sendSuccess(res, await amenitiesService.listAmenityTypes());
});

export const createAmenityType = asyncHandler(async (req, res) => {
	const type = await amenitiesService.createAmenityType(req.body, req.user!.id);
	sendSuccess(res, { amenityType: type }, { status: 201 });
});

export const updateAmenityType = asyncHandler(async (req, res) => {
	const type = await amenitiesService.updateAmenityType(req.params.id, req.body, req.user!.id);
	sendSuccess(res, { amenityType: type });
});

export const setAmenityTypeHidden = asyncHandler(async (req, res) => {
	const type = await amenitiesService.setAmenityTypeHidden(req.params.id, req.body.hidden, req.user!.id);
	sendSuccess(res, { amenityType: type });
});

export const listAmenities = asyncHandler(async (req, res) => {
	const query = req.query as unknown as ListAmenitiesInput;
	sendSuccess(res, await amenitiesService.listAmenities(query));
});

export const createAmenity = asyncHandler(async (req, res) => {
	const amenity = await amenitiesService.createAmenity(req.body, req.user!.id);
	sendSuccess(res, { amenity }, { status: 201 });
});

export const setAmenityHidden = asyncHandler(async (req, res) => {
	const amenity = await amenitiesService.setAmenityHidden(req.params.id, req.body.hidden, req.user!.id);
	sendSuccess(res, { amenity });
});
