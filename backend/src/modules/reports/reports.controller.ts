import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import { createReport } from './reports.service';

export const create = asyncHandler(async (req, res) => {
  const body = req.body as { targetType: 'listing'|'review'|'roommatePost'|'comment'; targetId: string; reason: 'fake'|'wrong_price'|'scam'|'offensive'|'spam'; note?: string };
  const report = await createReport(req.user!.id, body.targetType, body.targetId, body.reason, body.note);
  sendSuccess(res, { report }, { status: 201 });
});
