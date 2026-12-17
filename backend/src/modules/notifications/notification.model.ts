import { Schema, model, InferSchemaType } from 'mongoose';
import { NOTIFICATION_TYPE } from '../../constants/statuses';

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // người nhận
    type: { type: String, enum: NOTIFICATION_TYPE, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    // Đối tượng liên quan (đa hình) để bấm vào mở đúng trang
    refType: { type: String },
    refId: { type: Schema.Types.ObjectId },
    refStatus: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'notifications' },
);

// Chuông thông báo
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

export type INotification = InferSchemaType<typeof notificationSchema>;
export const Notification = model('Notification', notificationSchema);
