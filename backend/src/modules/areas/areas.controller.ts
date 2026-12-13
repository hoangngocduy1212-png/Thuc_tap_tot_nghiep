import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as areasService from './areas.service';
import type { CreateAreaInput, ListAreasInput, UpdateAreaInput } from './areas.validation';

export const listAreas = asyncHandler(async (req, res) => {
	const query = req.query as unknown as ListAreasInput;
	const result = await areasService.listAreas(query);
	sendSuccess(res, result.areas, { meta: { page: query.page, limit: query.limit, total: result.total } });
});

export const resolveAreas = asyncHandler(async (req, res) => {
	const query = req.query as unknown as { q: string };
	sendSuccess(res, await areasService.resolveAreaNames(query.q));
});

export const createArea = asyncHandler(async (req, res) => {
	const area = await areasService.createArea(req.body as CreateAreaInput, req.user!.id);
	sendSuccess(res, { area }, { status: 201 });
});

export const updateArea = asyncHandler(async (req, res) => {
	const body = req.body as UpdateAreaInput;
	const area = await areasService.updateArea(req.params.id, body, req.user!.id);
	sendSuccess(res, { area });
});

export const setAreaHidden = asyncHandler(async (req, res) => {
	const area = await areasService.setAreaHidden(req.params.id, req.body.hidden, req.user!.id);
	sendSuccess(res, { area });
});
