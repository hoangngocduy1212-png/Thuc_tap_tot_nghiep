import { Schema, model, InferSchemaType } from 'mongoose';
import { ROOMMATE_STATUS } from '../../constants/statuses';
import { imageSchema } from '../../utils/commonSchemas';

// Không có trường số điện thoại hay số phòng. Service chặn dãy số điện thoại
// trong title, description, requirements trước khi lưu.
const roommatePostSchema = new Schema(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tenancyId: { type: Schema.Types.ObjectId, ref: 'Tenancy', required: true }, // chứng minh quyền đăng
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000 },
    images: { type: [imageSchema], default: [] },
    areaId: { type: Schema.Types.ObjectId, ref: 'Area', required: true },
    sharePrice: { type: Number, required: true, min: 0 }, // tiền chia mỗi người
    slotsNeeded: { type: Number, required: true, min: 1 },
    requirements: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: ROOMMATE_STATUS, default: 'looking' },
    deletedAt: { type: Date, default: null },
    likeCount: { type: Number, default: 0, min: 0 },
    commentCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'roommatePosts' },
);

roommatePostSchema.index({ status: 1, areaId: 1, sharePrice: 1 });
roommatePostSchema.index({ authorId: 1 });
roommatePostSchema.index({ tenancyId: 1 }); // thu hồi xác nhận thì đóng các bài liên quan
// Job tự đóng bài quá 60 ngày không cập nhật
roommatePostSchema.index({ status: 1, updatedAt: 1 });

export type IRoommatePost = InferSchemaType<typeof roommatePostSchema>;
export const RoommatePost = model('RoommatePost', roommatePostSchema);
