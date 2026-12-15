import { Types } from 'mongoose';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { Listing } from '../listings/listing.model';
import { Conversation } from './conversation.model';
import { Message } from './message.model';

export async function openLandlordConversation(renterId: string, listingId: string) {
  const listing = await Listing.findOne({ _id: listingId, deletedAt: null }).select('_id ownerId status roomStatus').lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');

  const participantIds = [renterId, String(listing.ownerId)].sort();
  const existing = await Conversation.findOne({ type: 'landlord', listingId, participantIds: { $all: participantIds, $size: 2 } }).lean();
  if (existing) return existing;

  if (listing.status !== 'approved' || listing.roomStatus === 'full') {
    throw new AppError(400, ERROR_CODES.LISTING_NOT_AVAILABLE, 'Tin đang ẩn, khóa hoặc đã hết phòng nên không thể mở hội thoại mới');
  }

  try {
    return await Conversation.create({
      type: 'landlord',
      listingId,
      participantIds: participantIds.map((id) => new Types.ObjectId(id)),
      status: 'open',
    });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      const duplicate = await Conversation.findOne({ type: 'landlord', listingId, participantIds: { $all: participantIds, $size: 2 } }).lean();
      if (duplicate) return duplicate;
    }
    throw error;
  }
}

export async function listConversations(userId: string, type?: string) {
  const filter: Record<string, unknown> = { participantIds: userId };
  if (type) filter.type = type;
  return Conversation.find(filter).sort({ updatedAt: -1 }).lean();
}

export async function assertConversationMember(conversationId: string, userId: string) {
  const conversation = await Conversation.findById(conversationId).lean();
  if (!conversation) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy hội thoại');
  if (!conversation.participantIds.some((id) => String(id) === userId) && String(conversation.assignedTo ?? '') !== userId) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không phải thành viên hội thoại này');
  }
  return conversation;
}

export async function getMessages(conversationId: string, userId: string, before?: string, limit = 50) {
  await assertConversationMember(conversationId, userId);
  const filter: Record<string, unknown> = { conversationId };
  if (before) filter._id = { $lt: before };
  return Message.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
}

export async function sendMessage(conversationId: string, userId: string, content: string) {
  await assertConversationMember(conversationId, userId);
  const message = await Message.create({ conversationId, senderId: userId, senderType: 'user', content });
  await Conversation.updateOne({ _id: conversationId }, { $set: { updatedAt: new Date() } });
  return message;
}
