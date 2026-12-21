import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ACTIVE_USER_STATUS, LANDLORD_ROLE, SELF_REGISTER_ROLES } from '../../src/constants/roles';
import { Conversation } from '../../src/modules/chat/conversation.model';
import { Message } from '../../src/modules/chat/message.model';
import { Appointment } from '../../src/modules/appointments/appointment.model';
import { Listing } from '../../src/modules/listings/listing.model';
import { Notification } from '../../src/modules/notifications/notification.model';
import { User } from '../../src/modules/users/user.model';
import { setChatRealtimeHook } from '../../src/modules/chat/chat.service';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let renterId: mongoose.Types.ObjectId;
let landlordId: mongoose.Types.ObjectId;
let outsiderId: mongoose.Types.ObjectId;
let lockedId: mongoose.Types.ObjectId;
let listingId: mongoose.Types.ObjectId;
let renterToken: string;
let landlordToken: string;
let outsiderToken: string;
let lockedToken: string;
const TEST_SECRET = 'vinrent-test-secret-for-chat-integration';

function tokenFor(id: string, role = 'renter') {
  return jwt.sign({ role }, TEST_SECRET, { subject: id, expiresIn: '1h' });
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_chat_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_chat_test');
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  await Promise.all([User.init(), Listing.init(), Appointment.init(), Conversation.init(), Message.init(), Notification.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all([Appointment.deleteMany({}), Conversation.deleteMany({}), Message.deleteMany({}), Listing.deleteMany({}), User.deleteMany({}), Notification.deleteMany({})]);
  const passwordHash = await bcrypt.hash('chat-test-password-123', 10);
  const [renter, landlord, outsider, locked] = await Promise.all([
    User.create({ email: 'renter-chat@example.test', passwordHash, name: 'Người thuê', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS }),
    User.create({ email: 'landlord-chat@example.test', passwordHash, name: 'Chủ trọ', phone: '0901234567', role: LANDLORD_ROLE, status: ACTIVE_USER_STATUS }),
    User.create({ email: 'outsider-chat@example.test', passwordHash, name: 'Người ngoài', role: SELF_REGISTER_ROLES[0], status: ACTIVE_USER_STATUS }),
    User.create({ email: 'locked-chat@example.test', passwordHash, name: 'Tài khoản khóa', role: SELF_REGISTER_ROLES[0], status: 'locked' }),
  ]);
  renterId = renter._id;
  landlordId = landlord._id;
  outsiderId = outsider._id;
  lockedId = locked._id;
  renterToken = tokenFor(String(renterId));
  landlordToken = tokenFor(String(landlordId), LANDLORD_ROLE);
  outsiderToken = tokenFor(String(outsiderId));
  lockedToken = tokenFor(String(lockedId));
  const listing = await Listing.create({
    ownerId: landlordId,
    title: 'Phòng gần công viên',
    price: 2_250_000,
    area: 22,
    address: 'Thủ Đức, TP. Hồ Chí Minh',
    status: 'approved',
    roomStatus: 'available',
    deletedAt: null,
    images: [{ url: 'https://example.test/room.jpg', publicId: 'room' }],
  });
  listingId = listing._id;
});

describe('landlord chat API', () => {
  it('creates one conversation and one listing card when open requests race', async () => {
    const responses = await Promise.all([
      request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).then((response) => response),
      request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).then((response) => response),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(responses[0].body.data.conversationId).toBe(responses[1].body.data.conversationId);
    expect(responses.filter((response) => response.body.data.created)).toHaveLength(1);
    expect(await Conversation.countDocuments({})).toBe(1);
    expect(await Message.countDocuments({ type: 'listing_card' })).toBe(1);
    expect(await Message.countDocuments({ type: 'text' })).toBe(1);
    const conversation = await Conversation.findById(responses[0].body.data.conversationId).lean();
    expect(conversation?.lastMessage).toMatchObject({ type: 'text', content: 'Chào anh/chị, em quan tâm phòng này, còn phòng không ạ?' });
    expect(conversation?.lastMessageAt).toBeTruthy();
    const card = await Message.findOne({ type: 'listing_card' }).lean();
    expect(card?.listingSnapshot).toMatchObject({ title: 'Phòng gần công viên', price: 2_250_000, roomStatus: 'available' });
  });

  it('does not emit another read event when no unread message remains', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const conversationId = opened.body.data.conversationId;
    const events: string[] = [];
    setChatRealtimeHook((event) => { if (event.type === 'message:read') events.push(event.type); });
    try {
      await request(app).post(`/api/v1/chat/conversations/${conversationId}/read`).set('Authorization', `Bearer ${renterToken}`).expect(200);
      expect(events).toHaveLength(0);
      await request(app).post(`/api/v1/chat/conversations/${conversationId}/read`).set('Authorization', `Bearer ${landlordToken}`).expect(200);
      const readAgain = await request(app).post(`/api/v1/chat/conversations/${conversationId}/read`).set('Authorization', `Bearer ${landlordToken}`).expect(200);
      expect(readAgain.body.data.lastReadAt).toBeTruthy();
      expect(events).toHaveLength(1);
    } finally {
      setChatRealtimeHook(undefined);
    }
  });

  it('preserves the client message id in the REST response and database', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const clientId = 'client-message-id-1';
    const response = await request(app).post(`/api/v1/chat/conversations/${opened.body.data.conversationId}/messages`)
      .set('Authorization', `Bearer ${renterToken}`).send({ content: 'Tin có client id', clientId }).expect(201);
    expect(response.body.data.message.clientId).toBe(clientId);
    expect(await Message.findById(response.body.data.message._id).select('clientId').lean()).toMatchObject({ clientId });
  });

  it('does not persist or emit the same client message twice', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const conversationId = opened.body.data.conversationId;
    const events: string[] = [];
    const clientId = 'client-message-id-retry';
    setChatRealtimeHook((event) => { if (event.type === 'message:new') events.push(event.type); });
    try {
      const first = await request(app).post(`/api/v1/chat/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${renterToken}`).send({ content: 'Chỉ lưu một lần', clientId }).expect(201);
      const retry = await request(app).post(`/api/v1/chat/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${renterToken}`).send({ content: 'Chỉ lưu một lần', clientId }).expect(201);
      expect(retry.body.data.message._id).toBe(first.body.data.message._id);
      expect(await Message.countDocuments({ conversationId, clientId })).toBe(1);
      expect(events).toHaveLength(1);
    } finally {
      setChatRealtimeHook(undefined);
    }
  });

  it('keeps initial card unread for landlord, then clears unread on read', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const conversationId = opened.body.data.conversationId;
    const beforeRead = await request(app).get('/api/v1/chat/conversations').set('Authorization', `Bearer ${landlordToken}`).expect(200);
    expect(beforeRead.body.data[0].unreadCount).toBe(2);
    await request(app).post(`/api/v1/chat/conversations/${conversationId}/read`).set('Authorization', `Bearer ${landlordToken}`).expect(200);
    const afterRead = await request(app).get('/api/v1/chat/conversations').set('Authorization', `Bearer ${landlordToken}`).expect(200);
    expect(afterRead.body.data[0].unreadCount).toBe(0);
  });

  it('denies outsiders from reading and sending, and locked accounts cannot send', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const conversationId = opened.body.data.conversationId;
    await request(app).get(`/api/v1/chat/conversations/${conversationId}/messages`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    await request(app).post(`/api/v1/chat/conversations/${conversationId}/messages`).set('Authorization', `Bearer ${outsiderToken}`).send({ content: 'Xin chào' }).expect(403);
    await request(app).post(`/api/v1/chat/conversations/${conversationId}/messages`).set('Authorization', `Bearer ${lockedToken}`).send({ content: 'Xin chào' }).expect(403);
    expect(await Message.countDocuments({ conversationId })).toBe(2);
  });

  it('paginates by timestamp and id without duplicate or missing messages', async () => {
    const opened = await request(app).post('/api/v1/chat/conversations/landlord').set('Authorization', `Bearer ${renterToken}`).send({ listingId }).expect(201);
    const conversationId = opened.body.data.conversationId;
    for (const content of ['Tin 1', 'Tin 2', 'Tin 3', 'Tin 4', 'Tin 5', 'Dòng một  \n  Dòng hai']) {
      await request(app).post(`/api/v1/chat/conversations/${conversationId}/messages`).set('Authorization', `Bearer ${renterToken}`).send({ content }).expect(201);
    }
    const loaded: string[] = [];
    let before: string | undefined;
    do {
      const query = before ? `?limit=2&before=${before}` : '?limit=2';
      const response = await request(app).get(`/api/v1/chat/conversations/${conversationId}/messages${query}`).set('Authorization', `Bearer ${renterToken}`).expect(200);
      const page = response.body.data.messages as Array<{ _id: string }>;
      loaded.push(...page.map((message) => message._id));
      before = page.length === 2 ? page[page.length - 1]._id : undefined;
    } while (before);
    expect(new Set(loaded).size).toBe(loaded.length);
    expect(loaded).toHaveLength(8);
    expect(await Message.findOne({ conversationId, content: 'Dòng một\nDòng hai' })).toBeTruthy();
  });

  it('opens the same appointment conversation for both parties without impersonating the renter', async () => {
    const appointment = await Appointment.create({
      listingId,
      renterId,
      landlordId,
      time: new Date(Date.now() + 48 * 60 * 60_000),
      respondBy: new Date(Date.now() + 24 * 60 * 60_000),
      status: 'confirmed',
    });
    const landlordOpen = await request(app).post('/api/v1/chat/conversations/appointment').set('Authorization', `Bearer ${landlordToken}`).send({ appointmentId: appointment._id }).expect(201);
    const renterOpen = await request(app).post('/api/v1/chat/conversations/appointment').set('Authorization', `Bearer ${renterToken}`).send({ appointmentId: appointment._id }).expect(200);
    expect(landlordOpen.body.data.conversationId).toBe(renterOpen.body.data.conversationId);
    expect(renterOpen.body.data.created).toBe(false);
    expect(await Message.countDocuments({ type: 'listing_card' })).toBe(0);
    expect(await Message.countDocuments({ senderType: 'system', type: 'system' })).toBe(1);
    await request(app).post('/api/v1/chat/conversations/appointment').set('Authorization', `Bearer ${outsiderToken}`).send({ appointmentId: appointment._id }).expect(403);
  });
});