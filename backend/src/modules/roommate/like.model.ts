import { Schema, model, InferSchemaType } from 'mongoose';

// Bấm lại để bỏ like thì xóa bản ghi.
const likeSchema = new Schema(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'RoommatePost', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'likes' },
);

// Mỗi tài khoản một like mỗi bài
likeSchema.index({ postId: 1, userId: 1 }, { unique: true });

export type ILike = InferSchemaType<typeof likeSchema>;
export const Like = model('Like', likeSchema);
