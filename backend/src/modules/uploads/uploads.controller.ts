import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as uploadsService from './uploads.service';

export const signature = asyncHandler(async (req, res) => {
	sendSuccess(res, await uploadsService.getUploadSignature(req.user!.id, req.query as never));
});

export const remove = asyncHandler(async (req, res) => {
	await uploadsService.deleteUpload(req.user!.id, req.params.publicId);
	sendSuccess(res, { deleted: true });
});
