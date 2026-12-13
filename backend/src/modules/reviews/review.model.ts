import { Schema, model, InferSchemaType } from 'mongoose';

const reviewSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    renterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Lịch có status completed, chứng minh đã xem phòng (quan hệ 1–1)
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 2000 },
    ownerReply: { type: String, trim: true, maxlength: 2000 }, // chủ trọ trả lời một lần
    hidden: { type: Boolean, default: false }, // admin ẩn khi vi phạm
  },
  { timestamps: true, collection: 'reviews' },
);

// Mỗi người một đánh giá cho mỗi tin
reviewSchema.index({ listingId: 1, renterId: 1 }, { unique: true });

export type IReview = InferSchemaType<typeof reviewSchema>;
export const Review = model('Review', reviewSchema);
