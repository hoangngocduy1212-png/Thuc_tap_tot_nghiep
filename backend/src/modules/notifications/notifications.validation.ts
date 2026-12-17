import { z } from 'zod';

export const notificationsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  unread: z.enum(['true', 'false']).optional(),
});

export const notificationIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'ID thông báo không hợp lệ'),
});