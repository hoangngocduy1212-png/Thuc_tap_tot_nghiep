import { connectDB, disconnectDB } from '../src/config/db';
import { Area } from '../src/modules/areas/area.model';
import { Conversation } from '../src/modules/chat/conversation.model';
import { Message } from '../src/modules/chat/message.model';
import { Listing } from '../src/modules/listings/listing.model';
import { User } from '../src/modules/users/user.model';
import { withTransaction } from '../src/utils/transaction';

const greeting = 'Chào anh/chị, em quan tâm phòng này, còn phòng không ạ?';

async function migrate(): Promise<void> {
  await connectDB();
  await Conversation.init();
  const indexes = await Conversation.collection.indexes();
  if (indexes.some((index) => index.name === 'listingId_1_participantIds_1_type_1')) {
    await Conversation.collection.dropIndex('listingId_1_participantIds_1_type_1');
  }

  const conversations = await Conversation.find({ type: 'landlord', participantKey: { $exists: false } })
    .select('_id listingId participantIds updatedAt').lean();
  let migrated = 0;
  let skipped = 0;
  for (const conversation of conversations) {
    const participants = await User.find({ _id: { $in: conversation.participantIds } }).select('_id role').lean();
    const renter = participants.find((participant) => participant.role === 'renter');
    const landlord = participants.find((participant) => participant.role === 'landlord');
    if (!renter || !landlord || !conversation.listingId) { skipped += 1; continue; }
    const lastMessage = await Message.findOne({ conversationId: conversation._id }).sort({ createdAt: -1, _id: -1 }).lean();
    const readAt = lastMessage?.createdAt ?? conversation.updatedAt ?? new Date(0);
    await Conversation.updateOne({ _id: conversation._id, participantKey: { $exists: false } }, {
      $set: {
        participantKey: `${conversation.listingId}:${renter._id}:${landlord._id}`,
        ...(lastMessage ? {
          lastMessage: { type: lastMessage.type, content: lastMessage.content.slice(0, 180), senderId: lastMessage.senderId },
          lastMessageAt: lastMessage.createdAt,
        } : {}),
        readState: [{ userId: renter._id, lastReadAt: readAt }, { userId: landlord._id, lastReadAt: readAt }],
      },
    });
    migrated += 1;
  }

  let backfilled = 0;
  const emptyConversations = await Conversation.find({ type: 'landlord', listingId: { $exists: true } })
    .select('_id listingId participantIds').lean();
  for (const conversation of emptyConversations) {
    if (await Message.exists({ conversationId: conversation._id })) continue;
    const [listing, participants] = await Promise.all([
      Listing.findById(conversation.listingId).lean(),
      User.find({ _id: { $in: conversation.participantIds } }).select('_id role').lean(),
    ]);
    const renter = participants.find((participant) => participant.role === 'renter');
    const landlord = participants.find((participant) => participant.role === 'landlord');
    if (!listing || !renter || !landlord) { skipped += 1; continue; }
    const area = listing.areaId ? await Area.findById(listing.areaId).select('name').lean() : null;
    const createdAt = new Date();
    const snapshot = {
      listingId: listing._id,
      title: listing.title ?? 'Phòng trọ',
      price: listing.price ?? 0,
      area: listing.area ?? 0,
      address: listing.address ?? '',
      areaName: area?.name ?? listing.address ?? 'TP. Hồ Chí Minh',
      imageUrl: listing.images?.[0]?.url ?? '',
      roomStatus: listing.roomStatus,
    };
    await withTransaction(async (session) => {
      if (await Message.exists({ conversationId: conversation._id }).session(session)) return;
      const messages = await Message.create([
        { conversationId: conversation._id, senderId: renter._id, senderType: 'user', type: 'listing_card', content: snapshot.title, listingSnapshot: snapshot, createdAt },
        { conversationId: conversation._id, senderId: renter._id, senderType: 'user', type: 'text', content: greeting, createdAt: new Date(createdAt.getTime() + 1) },
      ], { session, ordered: true });
      const lastMessage = messages[1];
      await Conversation.updateOne({ _id: conversation._id }, {
        $set: {
          lastMessage: { type: 'text', content: greeting, senderId: renter._id },
          lastMessageAt: lastMessage.createdAt,
          readState: [
            { userId: renter._id, lastReadAt: lastMessage.createdAt },
            { userId: landlord._id, lastReadAt: new Date(0) },
          ],
        },
      }, { session });
    });
    backfilled += 1;
  }
  await Conversation.collection.createIndex({ participantIds: 1, lastMessageAt: -1 });
  await Conversation.collection.createIndex(
    { participantKey: 1 },
    { unique: true, partialFilterExpression: { type: 'landlord', participantKey: { $exists: true } } },
  );
  console.log(`[chat-migration] migrated=${migrated} backfilled=${backfilled} skipped=${skipped}`);
}

migrate().catch((error: unknown) => {
  console.error('[chat-migration] failed', error);
  process.exitCode = 1;
}).finally(async () => {
  await disconnectDB();
});