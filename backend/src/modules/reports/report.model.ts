import { Schema, model, InferSchemaType } from 'mongoose';
import {
  REPORT_TARGET, REPORT_REASON, REPORT_STATUS,
  CSKH_ACTION, ADMIN_ACTION, APPEAL_RESULT,
} from '../../constants/statuses';

const cskhActionSchema = new Schema(
  {
    action: { type: String, enum: CSKH_ACTION, required: true },
    note: { type: String, trim: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

/** Mô tả bắt buộc khi CSKH bấm "Chuyển admin". */
const escalationSchema = new Schema(
  {
    checked: { type: String, required: true, trim: true }, // đã kiểm tra gì
    why: { type: String, required: true, trim: true }, // vì sao cần admin
    proposal: { type: String, required: true, trim: true }, // đề xuất xử lý
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const adminDecisionSchema = new Schema(
  {
    action: { type: String, enum: ADMIN_ACTION, required: true },
    reason: { type: String, required: true, trim: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

/** Chủ nội dung phản đối kết quả; admin xem lại một lần. */
const appealSchema = new Schema(
  {
    content: { type: String, required: true, trim: true },
    at: { type: Date, default: Date.now },
    result: { type: String, enum: APPEAL_RESULT },
    note: { type: String, trim: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { _id: false },
);

const reportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: REPORT_TARGET, required: true },
    // Tham chiếu đa hình: trỏ tới collection tương ứng với targetType.
    // MongoDB không kiểm tra khóa ngoại nên service phải kiểm tra đối tượng tồn tại.
    targetId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, enum: REPORT_REASON, required: true },
    note: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: REPORT_STATUS, default: 'new' },
    claimedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    claimedAt: { type: Date },
    cskhAction: { type: cskhActionSchema },
    escalation: { type: escalationSchema },
    adminDecision: { type: adminDecisionSchema },
    appeal: { type: appealSchema },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'reports' },
);

// Mỗi người báo cáo một đối tượng một lần
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });
// Hàng đợi CSKH và admin
reportSchema.index({ status: 1, createdAt: 1 });
reportSchema.index({ targetType: 1, targetId: 1 });

export type IReport = InferSchemaType<typeof reportSchema>;
export const Report = model('Report', reportSchema);
