export const NOTIFICATION_TYPE_LABELS = {
  listing_approved: 'Tin đăng được duyệt',
  listing_rejected: 'Tin đăng bị từ chối',
  listing_revision_rejected: 'Tin đăng cần chỉnh sửa',
  listing_submitted: 'Tin đăng mới cần duyệt',
  appointment_new: 'Lịch hẹn mới',
  appointment_updated: 'Lịch hẹn cập nhật',
  appointment_reminder: 'Nhắc lịch hẹn',
  appointment_deadline: 'Sắp hết hạn phản hồi',
  appointment_expired: 'Lịch hẹn hết hạn',
  appointment_need_result: 'Cần chốt kết quả',
  appointment_unconfirmed: 'Lịch không xác nhận',
  tenancy_invited: 'Lời mời phòng đang thuê',
  tenancy_confirmed: 'Xác nhận thuê',
  tenancy_revoked: 'Xác nhận thuê đã bị thu hồi',
  post_liked: 'Lượt thích mới',
  post_commented: 'Bình luận mới',
  comment_replied: 'Phản hồi bình luận',
  post_closed: 'Bài ở ghép đã đóng',
  report_new: 'Báo cáo mới',
  report_escalated: 'Báo cáo được chuyển cấp',
  report_resolved: 'Báo cáo đã xử lý',
  conversation_waiting: 'Hội thoại cần hỗ trợ',
  chat_new_message: 'Tin nhắn mới',
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPE_LABELS;

export const NOTIFICATION_TYPE_ICONS: Record<NotificationType, 'calendar' | 'clock' | 'check' | 'bell' | 'message'> = {
  listing_approved: 'check', listing_rejected: 'bell', listing_revision_rejected: 'bell', listing_submitted: 'bell',
  appointment_new: 'calendar', appointment_updated: 'calendar', appointment_reminder: 'clock', appointment_deadline: 'clock',
  appointment_expired: 'clock', appointment_need_result: 'check', appointment_unconfirmed: 'bell',
  tenancy_invited: 'calendar', tenancy_confirmed: 'check', tenancy_revoked: 'bell', post_liked: 'bell', post_commented: 'message', comment_replied: 'message', post_closed: 'check',
  report_new: 'bell', report_escalated: 'bell', report_resolved: 'check', conversation_waiting: 'message', chat_new_message: 'message',
};

export interface NotificationItem {
  _id: string;
  type: NotificationType;
  title: string;
  message: string;
  refType?: string;
  refId?: string;
  refStatus?: string;
  read: boolean;
  createdAt: string;
}