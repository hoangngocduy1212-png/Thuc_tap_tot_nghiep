import { Types } from 'mongoose';
import { ERROR_CODES } from '../../constants/errorCodes';
import { AppError } from '../../utils/appError';
import { Comment } from '../roommate/comment.model';
import { RoommatePost } from '../roommate/roommatePost.model';
import { Listing } from '../listings/listing.model';
import { Review } from '../reviews/review.model';
import { Report } from './report.model';

export async function createReport(reporterId: string, targetType: 'listing'|'review'|'roommatePost'|'comment', targetId: string, reason: 'fake'|'wrong_price'|'scam'|'offensive'|'spam', note?: string) {
  let ownerId: Types.ObjectId | string | undefined;
  let target: unknown;

  if (targetType === 'listing') {
    target = await Listing.findOne({ _id: targetId, deletedAt: null }).select('ownerId').lean();
    if (target) ownerId = (target as { ownerId: Types.ObjectId }).ownerId;
  } else if (targetType === 'review') {
    target = await Review.findById(targetId).select('renterId hidden').lean();
    if (target) ownerId = (target as { renterId: Types.ObjectId }).renterId;
  } else if (targetType === 'roommatePost') {
    target = await RoommatePost.findOne({ _id: targetId, deletedAt: null }).select('authorId').lean();
    if (target) ownerId = (target as { authorId: Types.ObjectId }).authorId;
  } else {
    target = await Comment.findOne({ _id: targetId, deletedAt: null }).select('authorId hidden').lean();
    if (target) ownerId = (target as { authorId: Types.ObjectId }).authorId;
  }

  if (!target) throw new AppError(404, ERROR_CODES.TARGET_NOT_FOUND, 'Không tìm thấy nội dung cần báo cáo');
  if (ownerId && String(ownerId) === reporterId) {
    throw new AppError(403, ERROR_CODES.SELF_REPORT_NOT_ALLOWED, 'Bạn không thể tự báo cáo nội dung của chính mình');
  }

  const existing = await Report.findOne({ reporterId, targetType, targetId }).lean();
  if (existing) throw new AppError(409, ERROR_CODES.ALREADY_REPORTED, 'Bạn đã báo cáo nội dung này');

  try {
    return await Report.create({ reporterId, targetType, targetId, reason, note, status: 'new' });
  } catch (error: unknown) {
    if (typeof error === 'object' && error && 'code' in error && (error as { code: unknown }).code === 11000) {
      throw new AppError(409, ERROR_CODES.ALREADY_REPORTED, 'Bạn đã báo cáo nội dung này');
    }
    throw error;
  }
}
