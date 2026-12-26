import { Types } from 'mongoose';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { Listing } from '../listings/listing.model';
import { Area } from '../areas/area.model';
import { User } from '../users/user.model';
import { Appointment } from '../appointments/appointment.model';
import { Notification } from '../notifications/notification.model';
import { withTransaction } from '../../utils/transaction';
import { Conversation } from './conversation.model';
import { Message } from './message.model';
import { RoommatePost } from '../roommate/roommatePost.model';

export type ChatRealtimeEvent =
  | { type: 'message:new'; conversationId: string; message: unknown; recipientIds: string[] }
  | { type: 'message:read'; conversationId: string; userId: string; lastReadAt: Date };
export type ChatRealtimeHook = (event: ChatRealtimeEvent) => void | Promise<void>;
let realtimeHook: ChatRealtimeHook | undefined;

export function setChatRealtimeHook(hook: ChatRealtimeHook | undefined): void {
  realtimeHook = hook;
}

async function publishChatEvent(event: ChatRealtimeEvent): Promise<void> {
  if (!realtimeHook) return;
  try { await realtimeHook(event); } catch { /* Realtime delivery is best-effort. */ }
}

function participantKey(listingId: string, renterId: string, landlordId: string): string {
  return `${listingId}:${renterId}:${landlordId}`;
}

async function findLandlordConversation(key: string, listingId: string, renterId: string, landlordId: string) {
  const keyed = await Conversation.findOne({ type: 'landlord', participantKey: key }).lean();
  if (keyed) return keyed;
  const legacy = await Conversation.findOne({
    type: 'landlord', listingId, participantIds: { $all: [renterId, landlordId], $size: 2 },
  }).lean();
  if (!legacy) return null;
  await Conversation.updateOne({ _id: legacy._id, participantKey: { $exists: false } }, { $set: { participantKey: key } });
  return Conversation.findById(legacy._id).lean();
}

async function getListingSnapshot(listingId: string) {
  const listing = await Listing.findById(listingId).lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
  const area = listing.areaId ? await Area.findById(listing.areaId).select('name').lean() : null;
  return {
    listing,
    snapshot: {
      listingId: listing._id,
      title: listing.title ?? 'Phòng trọ',
      price: listing.price ?? 0,
      area: listing.area ?? 0,
      address: listing.address ?? '',
      areaName: area?.name ?? listing.address ?? 'TP. Hồ Chí Minh',
      imageUrl: listing.images?.[0]?.url ?? '',
      roomStatus: listing.roomStatus,
    },
  };
}

export async function openLandlordConversation(renterId: string, listingId: string) {
  const { listing, snapshot } = await getListingSnapshot(listingId);
  const landlordId = String(listing.ownerId);
  if (landlordId === renterId) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không thể tự nhắn tin cho chính mình');
  const key = participantKey(listingId, renterId, landlordId);
  const existing = await findLandlordConversation(key, listingId, renterId, landlordId);
  if (existing) return { conversation: existing, created: false };

  if (listing.deletedAt || listing.status !== 'approved' || listing.roomStatus !== 'available') {
    throw new AppError(400, ERROR_CODES.LISTING_NOT_AVAILABLE, 'Tin đang ẩn, khóa hoặc đã hết phòng nên không thể mở hội thoại mới');
  }
  const landlord = await User.findById(landlordId).select('_id status').lean();
  if (!landlord || landlord.status === 'locked') throw new AppError(400, ERROR_CODES.LISTING_NOT_AVAILABLE, 'Chủ trọ hiện không thể nhận hội thoại mới');

  const participantIds = [renterId, landlordId].map((id) => new Types.ObjectId(id));
  const createdAt = new Date();
  try {
    const conversation = await withTransaction(async (session) => {
      const [created] = await Conversation.create([{
        type: 'landlord', listingId, participantKey: key, participantIds, status: 'open',
        lastMessage: { type: 'text', content: 'Chào anh/chị, em quan tâm phòng này, còn phòng không ạ?', senderId: renterId },
        readState: [
          { userId: renterId, lastReadAt: createdAt },
          { userId: landlordId, lastReadAt: new Date(0) },
        ],
      }], { session });
      const messages = await Message.create([
        { conversationId: created._id, senderId: renterId, senderType: 'user', type: 'listing_card', content: snapshot.title, listingSnapshot: snapshot },
        { conversationId: created._id, senderId: renterId, senderType: 'user', type: 'text', content: 'Chào anh/chị, em quan tâm phòng này, còn phòng không ạ?' },
      ], { session, ordered: true });
      created.lastMessage = { type: 'text', content: messages[1].content, senderId: new Types.ObjectId(renterId) };
      created.lastMessageAt = messages[1].createdAt;
      await created.save({ session });
      return created.toObject();
    });
    const lastMessage = await Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1, _id: -1 }).lean();
    await publishChatEvent({ type: 'message:new', conversationId: String(conversation._id), message: lastMessage, recipientIds: [landlordId] });
    return { conversation, created: true };
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      const duplicate = await Conversation.findOne({ type: 'landlord', participantKey: key }).lean();
      if (duplicate) return { conversation: duplicate, created: false };
    }
    throw error;
  }
}

export async function openAppointmentConversation(userId: string, appointmentId: string) {
  const appointment = await Appointment.findById(appointmentId).lean();
  if (!appointment) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy lịch hẹn');
  const renterId = String(appointment.renterId);
  const landlordId = String(appointment.landlordId);
  if (userId !== renterId && userId !== landlordId) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không thuộc lịch hẹn này');
  const key = participantKey(String(appointment.listingId), renterId, landlordId);
  const existing = await findLandlordConversation(key, String(appointment.listingId), renterId, landlordId);
  if (existing) return { conversation: existing, created: false };

  const participantIds = [renterId, landlordId].map((id) => new Types.ObjectId(id));
  const counterpartId = userId === renterId ? landlordId : renterId;
  try {
    const conversation = await withTransaction(async (session) => {
      const [created] = await Conversation.create([{
        type: 'landlord', listingId: appointment.listingId, participantKey: key, participantIds, status: 'open',
        lastMessage: { type: 'system', content: 'Cuộc trò chuyện được mở từ lịch hẹn.' },
        readState: [
          { userId, lastReadAt: new Date() },
          { userId: counterpartId, lastReadAt: new Date(0) },
        ],
      }], { session });
      const [message] = await Message.create([{
        conversationId: created._id, senderType: 'system', type: 'system', content: 'Cuộc trò chuyện được mở từ lịch hẹn.',
      }], { session });
      created.lastMessageAt = message.createdAt;
      await created.save({ session });
      return created.toObject();
    });
    const message = await Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1, _id: -1 }).lean();
    await publishChatEvent({ type: 'message:new', conversationId: String(conversation._id), message, recipientIds: [counterpartId] });
    return { conversation, created: true };
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      const duplicate = await Conversation.findOne({ type: 'landlord', participantKey: key }).lean();
      if (duplicate) return { conversation: duplicate, created: false };
    }
    throw error;
  }
}

export async function openRoommateConversation(userId: string, postId: string) {
  const post = await RoommatePost.findOne({ _id: postId, deletedAt: null }).select('authorId title').lean();
  if (!post) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bài ở ghép');
  const landlordId = String(post.authorId);
  if (landlordId === userId) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không thể nhắn tin cho chính mình');
  const key = `${postId}:${userId}:${landlordId}`;
  const existing = await Conversation.findOne({ type: 'roommate', postId, participantKey: key }).lean();
  if (existing) return { conversation: existing, created: false };
  const participantIds = [userId, landlordId].map((id) => new Types.ObjectId(id));
  const createdAt = new Date();
  try {
    const conversation = await withTransaction(async (session) => {
      const [created] = await Conversation.create([{
        type: 'roommate', postId, participantKey: key, participantIds, status: 'open',
        lastMessage: { type: 'system', content: `Hội thoại về bài: ${post.title}` },
        readState: [
          { userId, lastReadAt: createdAt },
          { userId: landlordId, lastReadAt: new Date(0) },
        ],
      }], { session });
      const [message] = await Message.create([{
        conversationId: created._id, senderType: 'system', type: 'system', content: `Hội thoại về bài ở ghép: ${post.title}`,
      }], { session });
      created.lastMessageAt = message.createdAt;
      await created.save({ session });
      return created.toObject();
    });
    const message = await Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1, _id: -1 }).lean();
    await publishChatEvent({ type: 'message:new', conversationId: String(conversation._id), message, recipientIds: [landlordId] });
    return { conversation, created: true };
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      const duplicate = await Conversation.findOne({ type: 'roommate', postId, participantKey: key }).lean();
      if (duplicate) return { conversation: duplicate, created: false };
    }
    throw error;
  }
}

export async function listConversations(userId: string, query: { type?: string; listingId?: string; page: number; limit: number }) {
  const filter: Record<string, unknown> = { participantIds: userId };
  if (query.type && query.type !== 'all') filter.type = query.type;
  if (query.listingId) filter.listingId = query.listingId;
  const skip = (query.page - 1) * query.limit;
  const accountFilter = { participantIds: userId };
  const [conversations, total, allConversations] = await Promise.all([
    Conversation.find(filter).sort({ lastMessageAt: -1, createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
    Conversation.countDocuments(filter),
    Conversation.find(accountFilter).select('_id readState').lean(),
  ]);
  const unreadReadState = new Map(allConversations.map((conversation) => {
    const read = conversation.readState?.find((state) => String(state.userId) === userId);
    return [String(conversation._id), read?.lastReadAt ?? new Date(0)] as const;
  }));
  const earliestRead = Array.from(unreadReadState.values()).reduce((earliest, value) => value < earliest ? value : earliest, new Date());
  const unreadMessages = allConversations.length > 0
    ? await Message.find({
      conversationId: { $in: allConversations.map((conversation) => conversation._id) },
      senderId: { $ne: userId },
      senderType: { $ne: 'system' },
      createdAt: { $gt: earliestRead },
    }).select('conversationId createdAt').lean()
    : [];
  const unreadMap = new Map<string, number>();
  for (const message of unreadMessages) {
    const conversationId = String(message.conversationId);
    const threshold = unreadReadState.get(conversationId) ?? new Date(0);
    if (new Date(message.createdAt).getTime() > threshold.getTime()) {
      unreadMap.set(conversationId, (unreadMap.get(conversationId) ?? 0) + 1);
    }
  }
  const unreadCount = Array.from(unreadMap.values()).reduce((sum, count) => sum + count, 0);
  const items = await Promise.all(conversations.map(async (conversation) => {
    const otherId = conversation.participantIds.find((id) => String(id) !== userId);
    const [other, listing] = await Promise.all([
      otherId ? User.findById(otherId).select('name status role').lean() : null,
      conversation.listingId ? Listing.findById(conversation.listingId).select('title images status roomStatus deletedAt area price address').lean() : null,
    ]);
    const roommatePost = conversation.postId ? await RoommatePost.findById(conversation.postId).select('title deletedAt').lean() : null;
    return {
      ...conversation,
      otherParticipant: other ? { id: String(other._id), name: other.name, status: other.status, role: other.role } : null,
      listing: listing ? { id: String(conversation.listingId), title: listing.title, imageUrl: listing.images?.[0]?.url ?? '', status: listing.status, roomStatus: listing.roomStatus, deleted: Boolean(listing.deletedAt), price: listing.price, area: listing.area, address: listing.address } : null,
      roommatePost: roommatePost ? { id: String(conversation.postId), title: roommatePost.title, deleted: Boolean(roommatePost.deletedAt) } : null,
      unreadCount: unreadMap.get(String(conversation._id)) ?? 0,
    };
  }));
  return { conversations: items, meta: { page: query.page, limit: query.limit, total, unreadCount } };
}

export async function getConversation(conversationId: string, userId: string) {
  const conversation = await assertConversationMember(conversationId, userId);
  const otherId = conversation.participantIds.find((id) => String(id) !== userId);
  const [other, listing] = await Promise.all([
    otherId ? User.findById(otherId).select('name status role').lean() : null,
    conversation.listingId ? Listing.findById(conversation.listingId).select('title images status roomStatus deletedAt area price address').lean() : null,
  ]);
  const roommatePost = conversation.postId ? await RoommatePost.findById(conversation.postId).select('title deletedAt').lean() : null;
  const read = conversation.readState?.find((state) => String(state.userId) === userId);
  const unreadCount = await Message.countDocuments({ conversationId, senderId: { $ne: userId }, senderType: { $ne: 'system' }, createdAt: { $gt: read?.lastReadAt ?? new Date(0) } });
  return {
    ...conversation,
    otherParticipant: other ? { id: String(other._id), name: other.name, status: other.status, role: other.role } : null,
    listing: listing ? { id: String(conversation.listingId), title: listing.title, imageUrl: listing.images?.[0]?.url ?? '', status: listing.status, roomStatus: listing.roomStatus, deleted: Boolean(listing.deletedAt), price: listing.price, area: listing.area, address: listing.address } : null,
    roommatePost: roommatePost ? { id: String(conversation.postId), title: roommatePost.title, deleted: Boolean(roommatePost.deletedAt) } : null,
    unreadCount,
  };
}

export async function assertConversationMember(conversationId: string, userId: string) {
  const conversation = await Conversation.findById(conversationId).lean();
  if (!conversation) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy hội thoại');
  if (!conversation.participantIds.some((id) => String(id) === userId) && String(conversation.assignedTo ?? '') !== userId) {
    throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không phải thành viên hội thoại này');
  }
  return conversation;
}

export async function getMessages(conversationId: string, userId: string, before?: string, limit = 30) {
  await assertConversationMember(conversationId, userId);
  const filter: Record<string, unknown> = { conversationId };
  if (before) {
    const cursor = await Message.findOne({ _id: before, conversationId }).select('createdAt').lean();
    if (!cursor) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Con trỏ tin nhắn không hợp lệ');
    filter.$or = [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: before } },
    ];
  }
  return Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
}

export async function sendMessage(conversationId: string, userId: string, content: string, clientId?: string) {
  const conversation = await assertConversationMember(conversationId, userId);
  const user = await User.findById(userId).select('_id status').lean();
  if (!user || user.status === 'locked') throw new AppError(403, ERROR_CODES.ACCOUNT_LOCKED, 'Tài khoản đang bị khóa, không thể gửi tin nhắn');
  const normalized = content.trim().replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
  if (!normalized || normalized.length > 4000) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Nội dung tin nhắn không hợp lệ');
  const clientMessageFilter = clientId ? { conversationId, senderId: userId, clientId } : undefined;
  if (clientMessageFilter) {
    const existing = await Message.findOne(clientMessageFilter).lean();
    if (existing) return existing;
  }
  let message;
  try {
    message = await withTransaction(async (session) => {
      const [created] = await Message.create([{ conversationId, clientId, senderId: userId, senderType: 'user', type: 'text', content: normalized }], { session });
      await Conversation.updateOne({ _id: conversationId }, {
        $set: { lastMessage: { type: 'text', content: normalized.slice(0, 180), senderId: userId }, lastMessageAt: created.createdAt, updatedAt: created.createdAt },
      }, { session });
      return created.toObject();
    });
  } catch (error: unknown) {
    if (!clientMessageFilter || typeof error !== 'object' || !error || !('code' in error) || error.code !== 11000) throw error;
    const existing = await Message.findOne(clientMessageFilter).lean();
    if (!existing) throw error;
    return existing;
  }
  const recipientIds = conversation.participantIds.map(String).filter((id) => id !== userId);
  await publishChatEvent({ type: 'message:new', conversationId, message, recipientIds });
  return message;
}

export async function markConversationRead(conversationId: string, userId: string) {
  const conversation = await assertConversationMember(conversationId, userId);
  const readState = conversation.readState ?? [];
  const existing = readState.find((state) => String(state.userId) === userId);
  const unreadMessage = await Message.findOne({
    conversationId,
    senderId: { $ne: userId },
    senderType: { $ne: 'system' },
    createdAt: { $gt: existing?.lastReadAt ?? new Date(0) },
  }).sort({ createdAt: -1, _id: -1 }).select('createdAt').lean();
  if (!unreadMessage) {
    await Notification.updateMany({ userId, type: 'chat_new_message', refType: 'conversation', refId: conversationId, read: false }, { $set: { read: true } });
    return { conversationId, userId, lastReadAt: existing?.lastReadAt ?? new Date(0) };
  }

  const lastReadAt = new Date();
  if (existing) existing.lastReadAt = lastReadAt;
  else readState.push({ userId: new Types.ObjectId(userId), lastReadAt });
  await Conversation.updateOne({ _id: conversationId }, { $set: { readState } });
  await Notification.updateMany({ userId, type: 'chat_new_message', refType: 'conversation', refId: conversationId, read: false }, { $set: { read: true } });
  await publishChatEvent({ type: 'message:read', conversationId, userId, lastReadAt });
  return { conversationId, userId, lastReadAt };
}
