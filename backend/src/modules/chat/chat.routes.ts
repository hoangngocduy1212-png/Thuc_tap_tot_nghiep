import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './chat.controller';
import { conversationIdParamsSchema, conversationListingParamsSchema, landlordConversationSchema, messagesQuerySchema, sendMessageSchema } from './chat.validation';

const router = Router();

router.post('/listings/:id/conversations', requireAuth, requireRole('renter'), validate({ params: conversationListingParamsSchema }), controller.openByListing);
router.post('/chat/conversations/landlord', requireAuth, requireRole('renter'), validate({ body: landlordConversationSchema }), controller.openByBody);
router.get('/chat/conversations', requireAuth, controller.list);
router.get('/chat/conversations/:id/messages', requireAuth, validate({ params: conversationIdParamsSchema, query: messagesQuerySchema }), controller.messages);
router.post('/chat/conversations/:id/messages', requireAuth, validate({ params: conversationIdParamsSchema, body: sendMessageSchema }), controller.send);

export default router;
