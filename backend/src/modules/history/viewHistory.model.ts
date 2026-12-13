import { Schema, model, InferSchemaType } from 'mongoose';

const NINETY_DAYS_IN_SECONDS = 90 * 24 * 60 * 60;

const viewHistorySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    viewedAt: { type: Date, default: Date.now }, // lần xem gần nhất (upsert khi xem lại)
  },
  { collection: 'viewHistory' },
);

// Một dòng cho mỗi tin
viewHistorySchema.index({ userId: 1, listingId: 1 }, { unique: true });
// Tự xóa sau 90 ngày
viewHistorySchema.index({ viewedAt: 1 }, { expireAfterSeconds: NINETY_DAYS_IN_SECONDS });

export type IViewHistory = InferSchemaType<typeof viewHistorySchema>;
export const ViewHistory = model('ViewHistory', viewHistorySchema);
