import { Schema, model, InferSchemaType } from 'mongoose';
import { SENDER_TYPE } from '../../constants/statuses';

const listingSnapshotSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    title: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    area: { type: Number, required: true, min: 0 },
    address: { type: String, required: true, trim: true },
    areaName: { type: String, required: true, trim: true },
    imageUrl: { type: String, default: '' },
    roomStatus: { type: String, enum: ['available', 'full'], required: true },
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    clientId: { type: String, trim: true, maxlength: 80 },
    senderId: { type: Schema.Types.ObjectId, ref: 'User' }, // rỗng nếu là bot hoặc khách
    senderType: { type: String, enum: SENDER_TYPE, required: true },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    type: { type: String, enum: ['text', 'listing_card', 'system'], default: 'text', required: true },
    listingSnapshot: { type: listingSnapshotSchema },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'messages' },
);

// user và cskh bắt buộc có senderId; bot và guest thì không
messageSchema.pre('validate', function (next) {
  if (this.type === 'listing_card' && !this.listingSnapshot) {
    this.invalidate('listingSnapshot', 'listingSnapshot là bắt buộc với listing_card');
  }
  if (this.type !== 'listing_card' && this.listingSnapshot) {
    this.invalidate('listingSnapshot', 'listingSnapshot chỉ được dùng với listing_card');
  }
  if ((this.senderType === 'user' || this.senderType === 'cskh') && !this.senderId) {
    this.invalidate('senderId', 'senderId là bắt buộc với senderType user/cskh');
  }
  next();
});

// Tải lịch sử chat
messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index(
  { conversationId: 1, senderId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $exists: true } } },
);

export type IMessage = InferSchemaType<typeof messageSchema>;
export const Message = model('Message', messageSchema);
