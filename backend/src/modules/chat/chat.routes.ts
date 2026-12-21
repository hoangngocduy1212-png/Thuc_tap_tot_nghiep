import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { createChatMessageLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import * as controller from './chat.controller';
import { conversationIdParamsSchema, conversationListingParamsSchema, landlordConversationSchema, messagesQuerySchema, sendMessageSchema, conversationsQuerySchema, appointmentConversationSchema } from './chat.validation';

const router = Router();

router.post('/listings/:id/conversations', requireAuth, requireRole('renter'), validate({ params: conversationListingParamsSchema }), controller.openByListing);
router.post('/chat/conversations/landlord', requireAuth, requireRole('renter'), validate({ body: landlordConversationSchema }), controller.openByBody);
router.post('/chat/conversations/appointment', requireAuth, requireRole('renter', 'landlord'), validate({ body: appointmentConversationSchema }), controller.openFromAppointment);
router.get('/chat/conversations', requireAuth, requireRole('renter', 'landlord'), validate({ query: conversationsQuerySchema }), controller.list);
router.get('/chat/conversations/:id', requireAuth, requireRole('renter', 'landlord'), validate({ params: conversationIdParamsSchema }), controller.detail);
router.get('/chat/conversations/:id/messages', requireAuth, validate({ params: conversationIdParamsSchema, query: messagesQuerySchema }), controller.messages);
router.post('/chat/conversations/:id/messages', requireAuth, requireRole('renter', 'landlord'), createChatMessageLimiter(), validate({ params: conversationIdParamsSchema, body: sendMessageSchema }), controller.send);
router.post('/chat/conversations/:id/read', requireAuth, requireRole('renter', 'landlord'), validate({ params: conversationIdParamsSchema }), controller.read);

export default router;
