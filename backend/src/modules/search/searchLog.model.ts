import { Schema, model, InferSchemaType } from 'mongoose';

// Ghi mỗi lần tìm để đo chỉ tiêu: AI tách đúng >= 85% trên bộ 50 câu thử, tìm bằng AI < 6 giây.
const searchLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' }, // rỗng nếu là khách
    query: { type: String, trim: true }, // câu người dùng nhập
    parsedCriteria: { type: Schema.Types.Mixed }, // khu vực, giá tối đa, tiện ích, đặc điểm AI tách được
    usedAI: { type: Boolean, default: false },
    fallback: { type: Boolean, default: false }, // chuyển sang bộ lọc do AI lỗi
    durationMs: { type: Number, min: 0 },
    resultCount: { type: Number, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'searchLogs' },
);

searchLogSchema.index({ createdAt: -1 });
searchLogSchema.index({ usedAI: 1, fallback: 1, createdAt: -1 });

export type ISearchLog = InferSchemaType<typeof searchLogSchema>;
export const SearchLog = model('SearchLog', searchLogSchema);
