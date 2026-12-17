import { Schema, model, InferSchemaType } from 'mongoose';
import { APPOINTMENT_STATUS } from '../../constants/statuses';

const appointmentSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    renterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    landlordId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // lưu trùng từ listings.ownerId
    time: { type: Date, required: true }, // đúng khung 30 phút, kiểm tra ở service
    proposedTime: { type: Date }, // giờ chủ trọ đề xuất khi đổi giờ
    note: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: APPOINTMENT_STATUS, default: 'pending' },
    respondBy: { type: Date }, // hạn phản hồi của lượt hiện tại
    reminders: {
      type: [{ key: { type: String, required: true }, sentAt: { type: Date, required: true } }],
      default: [],
    },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'appointments' },
);

// Không trùng giờ giữa các lịch đã xác nhận của cùng một tin
appointmentSchema.index(
  { listingId: 1, time: 1 },
  { unique: true, partialFilterExpression: { status: 'confirmed' } },
);
// Đếm lịch đang chờ (tối đa 3) và danh sách của chủ trọ
appointmentSchema.index({ renterId: 1, status: 1 });
appointmentSchema.index({ landlordId: 1, status: 1 });
// Job quét lịch quá hạn
appointmentSchema.index({ status: 1, respondBy: 1 });
appointmentSchema.index({ status: 1, time: 1 });

export type IAppointment = InferSchemaType<typeof appointmentSchema>;
export const Appointment = model('Appointment', appointmentSchema);
