import { Schema, model, InferSchemaType } from 'mongoose';

const commentSchema = new Schema(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'RoommatePost', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Chỉ trả lời được một cấp: parentId luôn trỏ tới bình luận gốc (service kiểm tra)
    parentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },
    content: { type: String, required: true, trim: true, maxlength: 1000 },
    hidden: { type: Boolean, default: false }, // admin ẩn khi vi phạm
    deletedAt: { type: Date, default: null }, // tác giả xóa (xóa mềm)
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'comments' },
);

commentSchema.index({ postId: 1, createdAt: 1 });
commentSchema.index({ parentId: 1 });

export type IComment = InferSchemaType<typeof commentSchema>;
export const Comment = model('Comment', commentSchema);
