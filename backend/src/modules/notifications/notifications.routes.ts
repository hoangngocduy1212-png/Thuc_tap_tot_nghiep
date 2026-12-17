import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import * as controller from './notifications.controller';
import { notificationIdParamsSchema, notificationsQuerySchema } from './notifications.validation';

const router = Router();

router.get('/notifications', requireAuth, validate({ query: notificationsQuerySchema }), controller.list);
router.get('/notifications/unread-count', requireAuth, controller.unreadCount);
router.post('/notifications/read-all', requireAuth, controller.markAllRead);
router.post('/notifications/:id/read', requireAuth, validate({ params: notificationIdParamsSchema }), controller.markRead);

export default router;