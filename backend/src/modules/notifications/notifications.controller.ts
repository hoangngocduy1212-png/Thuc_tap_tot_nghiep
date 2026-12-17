import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './notifications.service';

export const list = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { page: number; limit: number; unread?: string };
  const result = await service.listNotifications(req.user!.id, query);
  sendSuccess(res, { notifications: result.notifications, unreadCount: result.meta.unreadCount }, { meta: result.meta });
});

export const unreadCount = asyncHandler(async (req, res) => {
  sendSuccess(res, { unreadCount: await service.countUnreadNotifications(req.user!.id) });
});

export const markRead = asyncHandler(async (req, res) => {
  sendSuccess(res, { notification: await service.markNotificationRead(req.user!.id, req.params.id) });
});

export const markAllRead = asyncHandler(async (req, res) => {
  sendSuccess(res, { updated: await service.markAllNotificationsRead(req.user!.id) });
});