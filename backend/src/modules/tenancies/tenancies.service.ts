import { AppError } from '../../utils/appError';
import { ERROR_CODES } from '../../constants/errorCodes';
import { withTransaction } from '../../utils/transaction';
import { Listing } from '../listings/listing.model';
import { User } from '../users/user.model';
import { RoommatePost } from '../roommate/roommatePost.model';
import { createNotification, publishNotification } from '../notifications/notifications.service';
import { Tenancy } from './tenancy.model';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function listingSummary(listing: unknown) {
  const item = listing as Record<string, unknown>;
  if (!item || typeof item !== 'object') return null;
  const images = Array.isArray(item.images) ? item.images as Array<{ url: string }> : [];
  return {
    _id: String(item._id), title: item.title, price: item.price, area: item.area, address: item.address,
    roomStatus: item.roomStatus, status: item.status, thumbnail: images[0]?.url ?? null,
  };
}

export async function createTenancy(landlordId: string, input: { listingId: string; renterEmail: string }) {
  const listing = await Listing.findOne({ _id: input.listingId, ownerId: landlordId, deletedAt: null }).lean();
  if (!listing) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tin đăng thuộc tài khoản của bạn');
  const renter = await User.findOne({ email: input.renterEmail.toLowerCase(), role: 'renter', status: 'active' }).lean();
  if (!renter) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy người thuê');
  const existing = await Tenancy.findOne({ listingId: listing._id, renterId: renter._id, status: { $in: ['pending', 'active'] } }).lean();
  if (existing) throw new AppError(409, 'TENANCY_ALREADY_EXISTS', 'Người thuê đã có lời mời hoặc đang thuê phòng này');
  const [tenancy] = await Tenancy.create([{ listingId: listing._id, renterId: renter._id, landlordId }]);
  const notification = await createNotification({ userId: renter._id, type: 'tenancy_invited', refType: 'tenancy', refId: tenancy._id });
  await publishNotification(notification);
  return tenancy;
}

export async function listMyTenancies(renterId: string) {
  await Tenancy.updateMany({ renterId, status: 'pending', invitedAt: { $lt: new Date(Date.now() - INVITE_TTL_MS) } }, { $set: { status: 'expired' } });
  const tenancies = await Tenancy.find({ renterId, status: { $in: ['pending', 'active'] } }).sort({ status: 1, invitedAt: -1 }).populate({ path: 'listingId', select: 'title price area address roomStatus status images' }).populate({ path: 'landlordId', select: 'name phone' }).lean();
  const pending = tenancies.filter((item) => item.status === 'pending').map((item) => ({ ...item, _id: String(item._id), listing: listingSummary(item.listingId), listingId: typeof item.listingId === 'object' ? String((item.listingId as { _id: unknown })._id) : String(item.listingId) }));
  const active = tenancies.filter((item) => item.status === 'active').map((item) => ({ ...item, _id: String(item._id), listing: listingSummary(item.listingId), listingId: typeof item.listingId === 'object' ? String((item.listingId as { _id: unknown })._id) : String(item.listingId) }));
  return { pending, active };
}

export async function acceptTenancy(renterId: string, tenancyId: string) {
  return withTransaction(async (session) => {
    const tenancy = await Tenancy.findOne({ _id: tenancyId, renterId, status: 'pending' }).session(session);
    if (!tenancy) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy lời mời đang chờ');
    if (Date.now() - new Date(tenancy.invitedAt).getTime() > INVITE_TTL_MS) {
      tenancy.status = 'expired'; await tenancy.save({ session });
      throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Lời mời đã hết hạn');
    }
    tenancy.status = 'active'; tenancy.respondedAt = new Date();
    await tenancy.save({ session });
    const notification = await createNotification({ userId: tenancy.landlordId, type: 'tenancy_confirmed', refType: 'tenancy', refId: tenancy._id, session });
    await publishNotification(notification);
    return tenancy.toObject();
  });
}

export async function declineTenancy(renterId: string, tenancyId: string) {
  const tenancy = await Tenancy.findOneAndUpdate({ _id: tenancyId, renterId, status: 'pending' }, { $set: { status: 'declined', respondedAt: new Date() } }, { new: true }).lean();
  if (!tenancy) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy lời mời đang chờ');
  return tenancy;
}

export async function revokeTenancy(landlordId: string, tenancyId: string) {
  return withTransaction(async (session) => {
    const tenancy = await Tenancy.findOne({ _id: tenancyId, landlordId, status: 'active' }).session(session);
    if (!tenancy) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy phòng đang thuê');
    tenancy.status = 'revoked'; tenancy.revokedAt = new Date(); await tenancy.save({ session });
    await RoommatePost.updateMany({ tenancyId: tenancy._id, status: { $in: ['looking'] } }, { $set: { status: 'closed' } }, { session });
    const notification = await createNotification({ userId: tenancy.renterId, type: 'tenancy_revoked', title: 'Xác nhận thuê đã bị thu hồi', message: 'Chủ trọ đã thu hồi xác nhận thuê phòng. Các bài ở ghép đang tìm người đã tự đóng.', refType: 'tenancy', refId: tenancy._id, session });
    await publishNotification(notification);
    return tenancy.toObject();
  });
}

export async function listLandlordTenancies(landlordId: string, query: { listingId?: string; status?: string }) {
  const filter: Record<string, unknown> = { landlordId, ...(query.listingId ? { listingId: query.listingId } : {}), ...(query.status ? { status: query.status } : {}) };
  const tenancies = await Tenancy.find(filter).sort({ invitedAt: -1 }).populate({ path: 'listingId', select: 'title price area address roomStatus status images' }).populate({ path: 'renterId', select: 'name email phone' }).lean();
  return tenancies;
}