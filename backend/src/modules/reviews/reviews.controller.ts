import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './reviews.service';

export const list = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { page: number; limit: number };
  const result = await service.listReviews(req.params.id, query.page, query.limit);
  sendSuccess(res, { reviews: result.reviews, distribution: result.distribution }, { meta: result.meta });
});

export const eligibility = asyncHandler(async (req, res) => {
  sendSuccess(res, await service.getEligibility(req.params.id, req.user!.id));
});

export const create = asyncHandler(async (req, res) => {
  const body = req.body as { appointmentId: string; rating: number; comment: string };
  const review = await service.createReview(req.user!.id, req.params.id, body.appointmentId, body.rating, body.comment);
  sendSuccess(res, { review }, { status: 201 });
});

export const update = asyncHandler(async (req, res) => {
  const body = req.body as { rating: number; comment: string };
  sendSuccess(res, { review: await service.updateReview(req.user!.id, req.params.id, body.rating, body.comment) });
});

export const reply = asyncHandler(async (req, res) => {
  const body = req.body as { ownerReply: string };
  sendSuccess(res, { review: await service.replyReview(req.user!.id, req.params.id, body.ownerReply) });
});
