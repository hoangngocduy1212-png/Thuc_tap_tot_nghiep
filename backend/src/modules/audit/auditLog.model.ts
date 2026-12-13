import { Schema, model, InferSchemaType } from 'mongoose';

// Chỉ ghi thêm, không sửa/xóa. Dùng đối chiếu khi có khiếu nại.
const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // admin hoặc CSKH
    // approve_listing, reject_listing, hide_content, lock_user, unlock_user, resolve_report...
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true }, // đa hình, xác định bởi targetType
    detail: { type: Schema.Types.Mixed }, // lý do, giá trị trước và sau
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'auditLogs' },
);

auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export type IAuditLog = InferSchemaType<typeof auditLogSchema>;
export const AuditLog = model('AuditLog', auditLogSchema);
