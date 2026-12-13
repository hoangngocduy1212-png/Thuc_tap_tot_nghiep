import { Schema, model, InferSchemaType } from 'mongoose';
import { SENDER_TYPE } from '../../constants/statuses';

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User' }, // rỗng nếu là bot hoặc khách
    senderType: { type: String, enum: SENDER_TYPE, required: true },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'messages' },
);

// user và cskh bắt buộc có senderId; bot và guest thì không
messageSchema.pre('validate', function (next) {
  if ((this.senderType === 'user' || this.senderType === 'cskh') && !this.senderId) {
    this.invalidate('senderId', 'senderId là bắt buộc với senderType user/cskh');
  }
  next();
});

// Tải lịch sử chat
messageSchema.index({ conversationId: 1, createdAt: 1 });

export type IMessage = InferSchemaType<typeof messageSchema>;
export const Message = model('Message', messageSchema);
