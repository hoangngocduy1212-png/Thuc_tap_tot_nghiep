import { Schema, model, InferSchemaType } from 'mongoose';
import { CONVERSATION_TYPE, CONVERSATION_STATUS } from '../../constants/statuses';

const conversationSchema = new Schema(
  {
    type: { type: String, enum: CONVERSATION_TYPE, required: true },
    participantIds: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    participantKey: { type: String },
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing' }, // chỉ loại landlord
    postId: { type: Schema.Types.ObjectId, ref: 'RoommatePost' }, // chỉ loại roommate
    guestSessionId: { type: String }, // khách chưa đăng nhập hỏi chatbot
    status: { type: String, enum: CONVERSATION_STATUS, required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User' }, // CSKH đang nhận
    satisfaction: { type: Number, min: 1, max: 5 }, // chấm khi kết thúc
    lastMessage: {
      type: {
        type: String,
        enum: ['text', 'listing_card', 'system'],
        required: true,
      },
      content: { type: String, trim: true, maxlength: 180 },
      senderId: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    lastMessageAt: { type: Date },
    readState: {
      type: [{
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        lastReadAt: { type: Date, required: true },
      }],
      default: [],
    },
  },
  { timestamps: true, collection: 'conversations' },
);

// Hàng đợi CSKH
conversationSchema.index({ status: 1, assignedTo: 1 });
conversationSchema.index({ participantIds: 1, lastMessageAt: -1 });
conversationSchema.index({ guestSessionId: 1 }, { sparse: true });
conversationSchema.index({ listingId: 1 }, { sparse: true });
conversationSchema.index({ postId: 1 }, { sparse: true });
conversationSchema.index({ participantKey: 1 }, { unique: true, partialFilterExpression: { type: 'landlord', participantKey: { $exists: true } } });
conversationSchema.index({ postId: 1, participantKey: 1 }, { unique: true, name: 'roommate_post_participant_unique', partialFilterExpression: { type: 'roommate', participantKey: { $exists: true } } });

export type IConversation = InferSchemaType<typeof conversationSchema>;
export const Conversation = model('Conversation', conversationSchema);
