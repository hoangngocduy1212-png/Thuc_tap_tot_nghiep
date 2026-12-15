import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './reviews.controller';
import { createReviewSchema, replyReviewSchema, reviewIdParamsSchema, reviewListQuerySchema, reviewListingParamsSchema, updateReviewSchema } from './reviews.validation';

const router = Router();

router.get('/listings/:id/reviews', validate({ params: reviewListingParamsSchema, query: reviewListQuerySchema }), controller.list);
router.get('/listings/:id/reviews/eligibility', requireAuth, requireRole('renter'), validate({ params: reviewListingParamsSchema }), controller.eligibility);
router.post('/listings/:id/reviews', requireAuth, requireRole('renter'), validate({ params: reviewListingParamsSchema, body: createReviewSchema }), controller.create);
router.put('/reviews/:id', requireAuth, requireRole('renter'), validate({ params: reviewIdParamsSchema, body: updateReviewSchema }), controller.update);
router.post('/reviews/:id/reply', requireAuth, requireRole('landlord'), validate({ params: reviewIdParamsSchema, body: replyReviewSchema }), controller.reply);

export default router;
