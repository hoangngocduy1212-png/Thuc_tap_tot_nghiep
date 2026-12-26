import type { ClientSession, Types } from 'mongoose';
import { AppError } from '../../utils/appError';
import { NOTIFICATION_TYPE } from '../../constants/statuses';
import { Notification } from './notification.model';

export interface CreateNotificationInput {
  userId: string | Types.ObjectId;
  type: (typeof NOTIFICATION_TYPE)[number];
  title?: string;
  message?: string;
  refType?: string;
  refId?: string | Types.ObjectId;
  refStatus?: string;
  session?: ClientSession;
}

export type NotificationRealtimeHook = (notification: unknown) => void | Promise<void>;
let realtimeHook: NotificationRealtimeHook | undefined;

const DEFAULT_TITLES: Record<(typeof NOTIFICATION_TYPE)[number], string> = {
  listing_approved: 'Tin đăng được duyệt', listing_rejected: 'Tin đăng bị từ chối', listing_revision_rejected: 'Tin đăng cần chỉnh sửa',
  listing_submitted: 'Tin đăng mới cần duyệt', appointment_new: 'Lịch hẹn mới', appointment_updated: 'Lịch hẹn đã cập nhật',
  appointment_reminder: 'Nhắc lịch hẹn', appointment_deadline: 'Sắp hết hạn phản hồi', appointment_expired: 'Lịch hẹn hết hạn',
  appointment_need_result: 'Cần chốt kết quả', appointment_unconfirmed: 'Lịch không xác nhận', tenancy_invited: 'Lời mời phòng đang thuê',
  tenancy_confirmed: 'Xác nhận thuê', tenancy_revoked: 'Xác nhận thuê đã bị thu hồi', post_liked: 'Lượt thích mới', post_commented: 'Bình luận mới', comment_replied: 'Phản hồi bình luận', post_closed: 'Bài ở ghép đã đóng',
  report_new: 'Báo cáo mới', report_escalated: 'Báo cáo được chuyển cấp', report_resolved: 'Báo cáo đã xử lý', conversation_waiting: 'Hội thoại cần hỗ trợ',
  chat_new_message: 'Tin nhắn mới',
};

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
  const title = input.title ?? (input.refType === 'review' ? 'Đánh giá mới' : DEFAULT_TITLES[input.type]);
  const message = input.message ?? 'Bạn có cập nhật mới. Mở để xem chi tiết.';
  const [notification] = await Notification.create(
    [{ userId: input.userId, type: input.type, title, message, refType: input.refType, refId: input.refId, refStatus: input.refStatus }],
    input.session ? { session: input.session } : undefined,
  );
  if (!input.session) await publishNotification(notification);
  return notification;
}

export async function listNotifications(userId: string, query: { page: number; limit: number; unread?: string }) {
  const filter = {
    userId,
    ...(query.unread === 'true' ? { read: false } : query.unread === 'false' ? { read: true } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [notifications, total, unreadCount, readCount, allCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, read: false }),
    Notification.countDocuments({ userId, read: true }),
    Notification.countDocuments({ userId }),
  ]);
  return { notifications, meta: { page: query.page, limit: query.limit, total, unreadCount, readCount, allCount } };
}

export async function markNotificationRead(userId: string, id: string) {
  const notification = await Notification.findOneAndUpdate({ _id: id, userId }, { $set: { read: true } }, { new: true }).lean();
  if (!notification) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông báo');
  return notification;
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const result = await Notification.updateMany({ userId, read: false }, { $set: { read: true } });
  return result.modifiedCount;
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  return Notification.countDocuments({ userId, read: false });
}