import { Schema, model, InferSchemaType } from 'mongoose';
import { CONVERSATION_TYPE, CONVERSATION_STATUS } from '../../constants/statuses';

const conversationSchema = new Schema(
  {
    type: { type: String, enum: CONVERSATION_TYPE, required: true },
    participantIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing' }, // chỉ loại landlord
    postId: { type: Schema.Types.ObjectId, ref: 'RoommatePost' }, // chỉ loại roommate
    guestSessionId: { type: String }, // khách chưa đăng nhập hỏi chatbot
    status: { type: String, enum: CONVERSATION_STATUS, required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' }, // CSKH đang nhận
    satisfaction: { type: Number, min: 1, max: 5 }, // chấm khi kết thúc
  },
  { timestamps: true, collection: 'conversations' },
);

// Hàng đợi CSKH
conversationSchema.index({ status: 1, assignedTo: 1 });
conversationSchema.index({ participantIds: 1, updatedAt: -1 });
conversationSchema.index({ guestSessionId: 1 }, { sparse: true });
conversationSchema.index({ listingId: 1 }, { sparse: true });
conversationSchema.index({ postId: 1 }, { sparse: true });
conversationSchema.index({ listingId: 1, participantIds: 1, type: 1 }, { unique: true, sparse: true, partialFilterExpression: { type: 'landlord' } });

export type IConversation = InferSchemaType<typeof conversationSchema>;
export const Conversation = model('Conversation', conversationSchema);
