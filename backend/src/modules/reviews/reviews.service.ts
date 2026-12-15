import { Types } from 'mongoose';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { withTransaction } from '../../utils/transaction';
import { Appointment } from '../appointments/appointment.model';
import { Listing } from '../listings/listing.model';
import { createNotification, publishNotification } from '../notifications/notifications.service';
import { Review } from './review.model';

async function recalculateListing(listingId: Types.ObjectId | string, session?: { inTransaction(): boolean }) {
  const reviews = await Review.find({ listingId, hidden: false }).select('rating').lean();
  const count = reviews.length;
  const avgRating = count ? reviews.reduce((sum, review) => sum + review.rating, 0) / count : 0;
  await Listing.updateOne({ _id: listingId }, { $set: { avgRating, reviewCount: count } }, session ? { session: session as never } : undefined);
}

export async function listReviews(listingId: string, page: number, limit: number) {
  const listing = await Listing.findById(listingId).select('_id').lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng');
  const filter = { listingId, hidden: false };
  const skip = (page - 1) * limit;
  const [reviews, total, grouped] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('renterId', 'name').lean(),
    Review.countDocuments(filter),
    Review.aggregate([
      { $match: { listingId: new Types.ObjectId(listingId), hidden: false } },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
    ]),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  for (const item of grouped) if (item._id >= 1 && item._id <= 5) distribution[item._id as 1 | 2 | 3 | 4 | 5] = item.count;
  return { reviews, distribution, meta: { page, limit, total } };
}

export async function getEligibility(listingId: string, renterId: string) {
  const completed = await Appointment.findOne({ listingId, renterId, status: 'completed' }).sort({ time: -1 }).lean();
  const review = await Review.findOne({ listingId, renterId }).lean();
  return {
    canReview: Boolean(completed),
    appointmentId: completed ? String(completed._id) : null,
    review: review ? { ...review, _id: String(review._id) } : null,
  };
}

export async function createReview(renterId: string, listingId: string, appointmentId: string, rating: number, comment: string) {
  let review: unknown;
  try {
    await withTransaction(async (session) => {
      const appointment = await Appointment.findOne({ _id: appointmentId, listingId, renterId, status: 'completed' }).session(session);
      if (!appointment) throw new AppError(403, ERROR_CODES.REVIEW_NOT_ALLOWED, 'Bạn cần có lịch hẹn đã hoàn thành với tin này để đánh giá');
      const existing = await Review.findOne({ listingId, renterId }).session(session);
      if (existing) throw new AppError(409, ERROR_CODES.REVIEW_ALREADY_EXISTS, 'Bạn đã đánh giá tin này');
      const [created] = await Review.create([{ listingId, renterId, appointmentId, rating, comment }], { session });
      review = created;
      await recalculateListing(listingId, session);
      const listing = await Listing.findById(listingId).select('ownerId').session(session).lean();
      if (listing?.ownerId) {
        await createNotification({ userId: listing.ownerId, type: 'appointment_updated', refType: 'review', refId: created._id, session });
      }
    });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      throw new AppError(409, ERROR_CODES.REVIEW_ALREADY_EXISTS, 'Bạn đã đánh giá tin này');
    }
    throw error;
  }
  return review;
}

export async function updateReview(renterId: string, reviewId: string, rating: number, comment: string) {
  let updated: unknown;
  await withTransaction(async (session) => {
    const review = await Review.findOne({ _id: reviewId, renterId }).session(session);
    if (!review) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy đánh giá của bạn');
    review.rating = rating;
    review.comment = comment;
    await review.save({ session });
    updated = review;
    await recalculateListing(review.listingId, session);
  });
  return updated;
}

export async function replyReview(landlordId: string, reviewId: string, ownerReply: string) {
  const review = await Review.findById(reviewId);
  if (!review) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy đánh giá');
  if (review.ownerReply) throw new AppError(409, ERROR_CODES.INVALID_STATE_TRANSITION, 'Chủ trọ đã trả lời đánh giá này');
  const listing = await Listing.findOne({ _id: review.listingId, ownerId: landlordId }).lean();
  if (!listing) throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không phải chủ tin của đánh giá này');
  review.ownerReply = ownerReply;
  await review.save();
  const notification = await createNotification({ userId: review.renterId, type: 'appointment_updated', refType: 'review', refId: review._id });
  await publishNotification(notification);
  return review;
}
