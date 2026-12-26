import { Router } from 'express';
import { requireAuth, optionalAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './roommate.controller';
import { closePostSchema, commentIdParamsSchema, createCommentSchema, createPostSchema, listPostsQuerySchema, postIdParamsSchema, updateCommentSchema, updatePostSchema } from './roommate.validation';

const router = Router();
const requireRenter = [requireAuth, requireRole('renter')];

router.get('/roommate-posts', optionalAuth, validate({ query: listPostsQuerySchema }), controller.list);
router.get('/roommate-posts/:id', optionalAuth, validate({ params: postIdParamsSchema }), controller.detail);
router.post('/roommate-posts', ...requireRenter, validate({ body: createPostSchema }), controller.create);
router.patch('/roommate-posts/:id', ...requireRenter, validate({ params: postIdParamsSchema, body: updatePostSchema }), controller.update);
router.post('/roommate-posts/:id/close', ...requireRenter, validate({ params: postIdParamsSchema, body: closePostSchema }), controller.close);
router.delete('/roommate-posts/:id', ...requireRenter, validate({ params: postIdParamsSchema }), controller.remove);
router.get('/me/roommate-posts', ...requireRenter, controller.listMine);
router.get('/me/roommate-posting', ...requireRenter, controller.eligibility);
router.post('/roommate-posts/:id/conversation', requireAuth, validate({ params: postIdParamsSchema }), controller.openConversation);
router.post('/roommate-posts/:id/like', requireAuth, validate({ params: postIdParamsSchema }), controller.like);
router.get('/roommate-posts/:id/comments', optionalAuth, validate({ params: postIdParamsSchema }), controller.comments);
router.post('/roommate-posts/:id/comments', requireAuth, validate({ params: postIdParamsSchema, body: createCommentSchema }), controller.addComment);
router.patch('/comments/:id', requireAuth, validate({ params: commentIdParamsSchema, body: updateCommentSchema }), controller.updateComment);
router.delete('/comments/:id', requireAuth, validate({ params: commentIdParamsSchema }), controller.deleteComment);

export default router;
