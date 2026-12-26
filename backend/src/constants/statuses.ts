// Tất cả trạng thái / enum dùng chung giữa model, service và API.
// Muốn thêm hoặc đổi trạng thái: sửa ở đây, không viết chuỗi cứng nơi khác.

// ---- Khu vực & tiện ích ----
export const AREA_LEVEL = ['province', 'ward'] as const;
export const AREA_TYPE = ['tinh_thanh', 'phuong', 'xa', 'dac_khu'] as const;
export type AreaType = (typeof AREA_TYPE)[number];
export const LEGACY_PROVINCE = ['hcm', 'binhduong', 'brvt'] as const;
export type LegacyProvince = (typeof LEGACY_PROVINCE)[number];
export const AMENITY_SOURCE = ['osm', 'admin'] as const;

// ---- Tin đăng ----
export const LISTING_STATUS = ['draft', 'pending', 'approved', 'rejected', 'hidden', 'locked'] as const;
export const ROOM_STATUS = ['available', 'full'] as const;
export const LOCK_REASON = ['violation', 'account'] as const;
export type ListingStatus = (typeof LISTING_STATUS)[number];

/** Chuyển trạng thái tin hợp lệ (mục 1.2 tài liệu luồng nghiệp vụ). */
export const LISTING_TRANSITIONS: Record<ListingStatus, ListingStatus[]> = {
  draft: ['pending'],
  pending: ['approved', 'rejected'],
  rejected: ['pending'],
  approved: ['hidden', 'locked'],
  hidden: ['approved', 'locked'],
  locked: ['hidden'],
};

// ---- Lịch hẹn ----
export const APPOINTMENT_STATUS = [
  'pending', 'confirmed', 'counter', 'rejected', 'expired',
  'completed', 'noshow', 'unconfirmed', 'cancelled',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUS)[number];

export const APPOINTMENT_REMINDER_CONFIG = {
  scanIntervalMs: 60_000,
  reminderOffsetsMs: [24 * 60 * 60_000, 60 * 60_000],
  responseDeadlineLeadMs: 2 * 60 * 60_000,
  resultReminderDelayMs: 60 * 60_000,
  unconfirmedDelayMs: 48 * 60 * 60_000,
} as const;

// ---- Xác nhận thuê ----
export const TENANCY_STATUS = ['pending', 'active', 'declined', 'expired', 'revoked'] as const;

// ---- Ở ghép ----
export const ROOMMATE_STATUS = ['looking', 'filled', 'closed', 'hidden'] as const;

// ---- Chat ----
export const CONVERSATION_TYPE = ['bot', 'cskh', 'landlord', 'roommate'] as const;
export const CONVERSATION_STATUS = ['bot', 'waiting_cskh', 'cskh_handling', 'open', 'closed'] as const;
export const SENDER_TYPE = ['user', 'guest', 'bot', 'cskh', 'system'] as const;

// ---- Báo cáo ----
export const REPORT_TARGET = ['listing', 'review', 'roommatePost', 'comment'] as const;
export const REPORT_REASON = ['fake', 'wrong_price', 'scam', 'offensive', 'spam'] as const;
export const REPORT_STATUS = ['new', 'processing', 'waiting_admin', 'resolved'] as const;
export const CSKH_ACTION = ['reject', 'warn', 'resolved'] as const;
export const ADMIN_ACTION = ['hide', 'lock', 'reject'] as const;
export const APPEAL_RESULT = ['upheld', 'overturned'] as const;

// ---- Thông báo ----
export const NOTIFICATION_TYPE = [
  'listing_approved', 'listing_rejected', 'listing_revision_rejected',
  'listing_submitted',
  'appointment_new', 'appointment_updated',
  'appointment_reminder', 'appointment_deadline', 'appointment_expired',
  'appointment_need_result', 'appointment_unconfirmed',
  'tenancy_invited', 'tenancy_confirmed', 'tenancy_revoked',
  'post_liked', 'post_commented', 'comment_replied', 'post_closed',
  'report_new', 'report_escalated', 'report_resolved',
  'conversation_waiting', 'chat_new_message',
] as const;
