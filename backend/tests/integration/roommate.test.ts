import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Area } from '../../src/modules/areas/area.model';
import { Comment } from '../../src/modules/roommate/comment.model';
import { Like } from '../../src/modules/roommate/like.model';
import { RoommatePost } from '../../src/modules/roommate/roommatePost.model';
import { Tenancy } from '../../src/modules/tenancies/tenancy.model';
import { Listing } from '../../src/modules/listings/listing.model';
import { User } from '../../src/modules/users/user.model';
import { Notification } from '../../src/modules/notifications/notification.model';
import { Conversation } from '../../src/modules/chat/conversation.model';
import { Message } from '../../src/modules/chat/message.model';

let replicaSet: MongoMemoryReplSet;
let app: import('express').Express;
let renterId: mongoose.Types.ObjectId;
let landlordId: mongoose.Types.ObjectId;
let outsiderId: mongoose.Types.ObjectId;
let listingId: mongoose.Types.ObjectId;
let areaId: mongoose.Types.ObjectId;
let renterToken: string;
let outsiderToken: string;
let landlordToken: string;
const TEST_SECRET = 'vinrent-test-secret-for-roommate-integration';

function tokenFor(id: string, role = 'renter') {
  return jwt.sign({ role }, TEST_SECRET, { subject: id, expiresIn: '1h' });
}

const postPayload = {
  title: 'Tìm bạn ở ghép phòng rộng',
  description: 'Phòng sạch sẽ, gần trạm xe buýt.',
  images: [],
  sharePrice: 1_500_000,
  slotsNeeded: 1,
  requirements: 'Giữ gìn vệ sinh chung.',
};

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = TEST_SECRET;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/vinrent_roommate_test';
  replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGODB_URI = replicaSet.getUri('vinrent_roommate_test');
  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
  await Promise.all([Area.init(), User.init(), Listing.init(), Tenancy.init(), RoommatePost.init(), Like.init(), Comment.init(), Notification.init(), Conversation.init(), Message.init()]);
}, 600_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) await replicaSet.stop();
});

beforeEach(async () => {
  await Promise.all([Tenancy.deleteMany({}), RoommatePost.deleteMany({}), Like.deleteMany({}), Comment.deleteMany({}), Listing.deleteMany({}), Area.deleteMany({}), User.deleteMany({}), Notification.deleteMany({}), Conversation.deleteMany({}), Message.deleteMany({})]);
  const passwordHash = await bcrypt.hash('roommate-test-password-123', 10);
  const [renter, landlord, outsider] = await Promise.all([
    User.create({ email: 'roommate-renter@example.test', passwordHash, name: 'Người thuê', role: 'renter', status: 'active' }),
    User.create({ email: 'roommate-landlord@example.test', passwordHash, name: 'Chủ trọ', role: 'landlord', status: 'active' }),
    User.create({ email: 'roommate-outsider@example.test', passwordHash, name: 'Người khác', role: 'renter', status: 'active' }),
  ]);
  renterId = renter._id;
  landlordId = landlord._id;
  outsiderId = outsider._id;
  renterToken = tokenFor(String(renterId));
  outsiderToken = tokenFor(String(outsiderId));
  landlordToken = tokenFor(String(landlordId), 'landlord');
  const area = await Area.create({ name: 'Phường Bình Trưng', level: 'ward', type: 'phuong' });
  areaId = area._id;
  const listing = await Listing.create({
    ownerId: landlordId,
    title: 'Phòng được xác nhận',
    price: 3_000_000,
    area: 24,
    address: 'Thành phố Hồ Chí Minh',
    areaId,
    status: 'approved',
    roomStatus: 'available',
    deletedAt: null,
    images: [{ url: 'https://example.test/room.jpg', publicId: 'room' }],
  });
  listingId = listing._id;
});

async function addTenancy(status: 'pending' | 'active' | 'declined' | 'expired' | 'revoked', invitedAt = new Date()) {
  return Tenancy.create({ listingId, renterId, landlordId, status, invitedAt });
}

async function createPublishedPost() {
  await addTenancy('active');
  const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(201);
  return response.body.data.post as { _id: string };
}

describe('roommate post authorization', () => {
  it('rejects posting when no tenancy exists', async () => {
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(403);
    expect(response.body.error.code).toBe('TENANCY_REQUIRED');
  });

  it.each([
    ['pending', 'TENANCY_PENDING'],
    ['declined', 'TENANCY_REJECTED'],
    ['expired', 'TENANCY_EXPIRED'],
    ['revoked', 'TENANCY_REVOKED'],
  ] as const)('rejects posting for tenancy state %s', async (status, errorCode) => {
    await addTenancy(status);
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(403);
    expect(response.body.error.code).toBe(errorCode);
  });

  it('expires a pending invitation after seven days and denies posting', async () => {
    const tenancy = await addTenancy('pending', new Date(Date.now() - 8 * 24 * 60 * 60 * 1000));
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(403);
    expect(response.body.error.code).toBe('TENANCY_EXPIRED');
    expect((await Tenancy.findById(tenancy._id))?.status).toBe('expired');
  });

  it('allows an active renter to publish immediately using the tenancy listing area', async () => {
    await addTenancy('active');
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(201);
    expect(response.body.data.post).toMatchObject({ status: 'looking', sharePrice: 1_500_000, area: { _id: String(areaId), name: 'Phường Bình Trưng' } });
    expect(response.body.data.post.tenancyId).toBeDefined();
    expect(response.body.data.post.listingId).toBeUndefined();
    expect(await RoommatePost.countDocuments({ authorId: renterId, tenancyId: { $exists: true }, areaId })).toBe(1);
  });

  it('does not accept tenancy or listing identity from the client', async () => {
    await addTenancy('active');
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send({ ...postPayload, tenancyId: new mongoose.Types.ObjectId(), listingId: new mongoose.Types.ObjectId() }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await RoommatePost.countDocuments({})).toBe(0);
  });

  it('prevents another renter from editing or deleting the post', async () => {
    await addTenancy('active');
    const created = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(201);
    const postId = created.body.data.post._id as string;
    const patch = await request(app).patch(`/api/v1/roommate-posts/${postId}`).set('Authorization', `Bearer ${outsiderToken}`).send({ title: 'Sửa trái phép' }).expect(403);
    expect(patch.body.error.code).toBe('NOT_OWNER');
    const deletion = await request(app).delete(`/api/v1/roommate-posts/${postId}`).set('Authorization', `Bearer ${outsiderToken}`).expect(403);
    expect(deletion.body.error.code).toBe('NOT_OWNER');
    expect((await RoommatePost.findById(postId))?.title).toBe(postPayload.title);
    expect((await RoommatePost.findById(postId))?.deletedAt).toBeNull();
  });

  it('rejects phone-number sequences in the title and description', async () => {
    await addTenancy('active');
    const response = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send({ ...postPayload, description: 'Liên hệ 0901234567' }).expect(400);
    expect(response.body.error.code).toBe('PHONE_NUMBER_DETECTED');
  });

  it('closes looking posts and notifies the renter when the landlord revokes tenancy', async () => {
    const tenancy = await addTenancy('active');
    const created = await request(app).post('/api/v1/roommate-posts').set('Authorization', `Bearer ${renterToken}`).send(postPayload).expect(201);
    await request(app).post(`/api/v1/tenancies/${tenancy._id}/revoke`).set('Authorization', `Bearer ${landlordToken}`).expect(200);
    expect((await RoommatePost.findById(created.body.data.post._id))?.status).toBe('closed');
    expect(await Notification.findOne({ userId: renterId, type: 'tenancy_revoked', refId: tenancy._id })).toBeTruthy();
  });

  it('auto-closes a looking post after sixty days and notifies its author on query', async () => {
    const created = await createPublishedPost();
    const staleAt = new Date(Date.now() - 61 * 24 * 60 * 60 * 1000);
    await RoommatePost.updateOne({ _id: created._id }, { $set: { updatedAt: staleAt } }, { timestamps: false });
    await request(app).post(`/api/v1/roommate-posts/${created._id}/like`).set('Authorization', `Bearer ${outsiderToken}`).expect(200);
    await request(app).post(`/api/v1/roommate-posts/${created._id}/comments`).set('Authorization', `Bearer ${outsiderToken}`).send({ content: 'Tôi quan tâm bài này.' }).expect(201);
    expect((await RoommatePost.findById(created._id))?.updatedAt.getTime()).toBe(staleAt.getTime());
    await request(app).get('/api/v1/roommate-posts').expect(200);
    expect((await RoommatePost.findById(created._id))?.status).toBe('closed');
    expect(await Notification.findOne({ userId: renterId, type: 'post_closed', refId: created._id })).toBeTruthy();
  });

  it('notifies the post owner about comments and the parent author about replies', async () => {
    const created = await createPublishedPost();
    const root = await request(app).post(`/api/v1/roommate-posts/${created._id}/comments`).set('Authorization', `Bearer ${outsiderToken}`).send({ content: 'Phòng còn trống không?' }).expect(201);
    await request(app).post(`/api/v1/roommate-posts/${created._id}/comments`).set('Authorization', `Bearer ${renterToken}`).send({ content: 'Còn bạn nhé.', parentId: root.body.data.comment._id }).expect(201);
    expect(await Notification.findOne({ userId: renterId, type: 'post_commented', refId: created._id })).toBeTruthy();
    expect(await Notification.findOne({ userId: outsiderId, type: 'comment_replied', refId: created._id })).toBeTruthy();
    expect((await RoommatePost.findById(created._id))?.commentCount).toBe(2);
  });

  it('opens one private conversation linked to the roommate post', async () => {
    const created = await createPublishedPost();
    const first = await request(app).post(`/api/v1/roommate-posts/${created._id}/conversation`).set('Authorization', `Bearer ${outsiderToken}`).expect(201);
    const second = await request(app).post(`/api/v1/roommate-posts/${created._id}/conversation`).set('Authorization', `Bearer ${outsiderToken}`).expect(200);
    expect(first.body.data.conversationId).toBe(second.body.data.conversationId);
    expect(await Conversation.countDocuments({ type: 'roommate', postId: created._id })).toBe(1);
    expect(await Message.countDocuments({ conversationId: first.body.data.conversationId })).toBe(1);
    await request(app).post(`/api/v1/roommate-posts/${created._id}/conversation`).set('Authorization', `Bearer ${renterToken}`).expect(403);
  });
});