import { asyncHandler } from '../../utils/asyncHandler';
import { sendSuccess } from '../../utils/apiResponse';
import * as service from './tenancies.service';

export const create = asyncHandler(async (req, res) => {
  sendSuccess(res, { tenancy: await service.createTenancy(req.user!.id, req.body) }, { status: 201 });
});
export const listMe = asyncHandler(async (req, res) => {
  sendSuccess(res, await service.listMyTenancies(req.user!.id));
});
export const accept = asyncHandler(async (req, res) => {
  sendSuccess(res, { tenancy: await service.acceptTenancy(req.user!.id, req.params.id) });
});
export const decline = asyncHandler(async (req, res) => {
  sendSuccess(res, { tenancy: await service.declineTenancy(req.user!.id, req.params.id) });
});
export const revoke = asyncHandler(async (req, res) => {
  sendSuccess(res, { tenancy: await service.revokeTenancy(req.user!.id, req.params.id) });
});
export const listLandlord = asyncHandler(async (req, res) => {
  sendSuccess(res, { tenancies: await service.listLandlordTenancies(req.user!.id, req.query as never) });
});