import type { ClientSession, Types } from 'mongoose';
import type { NOTIFICATION_TYPE } from '../../constants/statuses';
import { Notification } from './notification.model';

export interface CreateNotificationInput {
  userId: string | Types.ObjectId;
  type: (typeof NOTIFICATION_TYPE)[number];
  refType?: string;
  refId?: string | Types.ObjectId;
  session?: ClientSession;
}

export type NotificationRealtimeHook = (notification: unknown) => void | Promise<void>;
let realtimeHook: NotificationRealtimeHook | undefined;

export function setNotificationRealtimeHook(hook: NotificationRealtimeHook | undefined): void {
  realtimeHook = hook;
}

export async function publishNotification(notification: unknown): Promise<void> {
  if (!realtimeHook) return;
  try {
    await realtimeHook(notification);
  } catch {
    // Realtime delivery is best-effort and must not undo persisted business work.
  }
}

export async function createNotification(input: CreateNotificationInput) {
  const [notification] = await Notification.create(
    [{ userId: input.userId, type: input.type, refType: input.refType, refId: input.refId }],
    input.session ? { session: input.session } : undefined,
  );
  if (!input.session) await publishNotification(notification);
  return notification;
}