import { Types } from 'mongoose';
import { AppError } from '../../utils/appError';
import { ERROR_CODES } from '../../constants/errorCodes';
import { Tenancy } from '../tenancies/tenancy.model';
import { Listing } from '../listings/listing.model';
import { Area } from '../areas/area.model';
import { User } from '../users/user.model';
import { RoommatePost } from './roommatePost.model';
import { Like } from './like.model';
import { Comment } from './comment.model';
import { Notification } from '../notifications/notification.model';
import { createNotification, publishNotification } from '../notifications/notifications.service';

const TENANCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const POST_TTL_MS = 60 * 24 * 60 * 60 * 1000;
const PHONE_SEQUENCE = /(?:\+?\d[\s().-]*){9,}/;

function detectPhoneNumber(values: Array<string | undefined>): boolean {
	return values.some((value) => value && PHONE_SEQUENCE.test(value));
}

async function activeTenancyFor(renterId: string) {
	const expiry = new Date(Date.now() - TENANCY_TTL_MS);
	await Tenancy.updateMany({ renterId, status: 'pending', invitedAt: { $lt: expiry } }, { $set: { status: 'expired' } });
	const tenancy = await Tenancy.findOne({ renterId, status: 'active' }).sort({ respondedAt: -1, invitedAt: -1 }).lean();
	if (tenancy) return tenancy;

	const latest = await Tenancy.findOne({ renterId }).sort({ invitedAt: -1 }).select('status').lean();
	if (!latest) throw new AppError(403, 'TENANCY_REQUIRED', 'Chỉ người đang thuê và đã được chủ trọ xác nhận mới có thể đăng bài');
	if (latest.status === 'pending') throw new AppError(403, 'TENANCY_PENDING', 'Lời mời thuê phòng đang chờ xác nhận');
	if (latest.status === 'declined') throw new AppError(403, 'TENANCY_REJECTED', 'Lời mời thuê phòng đã bị từ chối');
	if (latest.status === 'expired') throw new AppError(403, 'TENANCY_EXPIRED', 'Lời mời thuê phòng đã hết hạn');
	if (latest.status === 'revoked') throw new AppError(403, 'TENANCY_REVOKED', 'Xác nhận thuê phòng đã bị chủ trọ thu hồi');
	throw new AppError(403, 'TENANCY_REQUIRED', 'Bạn chưa có phòng đang thuê được xác nhận');
}

function postInput(input: Record<string, unknown>) {
	const title = String(input.title ?? '').trim();
	const description = String(input.description ?? '').trim();
	const requirements = String(input.requirements ?? '').trim();
	if (detectPhoneNumber([title, description])) {
		throw new AppError(400, 'PHONE_NUMBER_DETECTED', 'Không đăng số điện thoại trong tiêu đề hoặc mô tả');
	}
	return { title, description, requirements, sharePrice: input.sharePrice, slotsNeeded: input.slotsNeeded, images: input.images ?? [] };
}

async function closeStalePosts(): Promise<number> {
	const cutoff = new Date(Date.now() - POST_TTL_MS);
	const stale = await RoommatePost.find({ status: 'looking', deletedAt: null, updatedAt: { $lt: cutoff } }).select('_id authorId').lean();
	let closed = 0;
	for (const post of stale) {
		const result = await RoommatePost.updateOne({ _id: post._id, status: 'looking', updatedAt: { $lt: cutoff } }, { $set: { status: 'closed' } });
		if (!result.modifiedCount) continue;
		closed += 1;
		const notification = await createNotification({
			userId: post.authorId,
			type: 'post_closed',
			title: 'Bài ở ghép đã tự đóng',
			message: 'Bài đăng đã quá 60 ngày không cập nhật và được tự động đóng.',
			refType: 'roommate',
			refId: post._id,
			refStatus: 'closed',
		});
		await publishNotification(notification);
	}
	return closed;
}

async function serializePost(post: Record<string, any>, viewerId?: string) {
	const [author, tenancy, liked] = await Promise.all([
		User.findById(post.authorId).select('name').lean(),
		Tenancy.findById(post.tenancyId).select('listingId').lean(),
		viewerId ? Like.exists({ postId: post._id, userId: viewerId }) : null,
	]);
	const listing = tenancy ? await Listing.findById(tenancy.listingId).select('title address area areaId images').lean() : null;
	const area = listing?.areaId ? await Area.findById(listing.areaId).select('name').lean() : null;
	return {
		...post,
		_id: String(post._id),
		author: author ? { _id: String(author._id), name: author.name } : null,
		listing: listing ? { title: listing.title, address: listing.address, area: listing.area, thumbnail: listing.images?.[0]?.url ?? null } : null,
		area: area ? { _id: String(area._id), name: area.name } : null,
		liked: Boolean(liked),
		isOwner: Boolean(viewerId && String(post.authorId) === viewerId),
	};
}

export async function createPost(renterId: string, input: Record<string, unknown>) {
	const tenancy = await activeTenancyFor(renterId);
	const listing = await Listing.findById(tenancy.listingId).select('areaId').lean();
	if (!listing?.areaId) throw new AppError(409, 'LISTING_AREA_UNAVAILABLE', 'Không thể xác định khu vực của phòng đang thuê');
	const [post] = await RoommatePost.create([{
		...postInput(input),
		authorId: renterId,
		tenancyId: tenancy._id,
		areaId: listing.areaId,
		status: 'looking',
		deletedAt: null,
	}]);
	return serializePost(post.toObject(), renterId);
}

export async function listPosts(renterId: string | undefined, query: { areaId?: string; minPrice?: number; maxPrice?: number; page: number; limit: number }) {
	await closeStalePosts();
	const filter: Record<string, unknown> = { status: 'looking', deletedAt: null };
	if (query.areaId) filter.areaId = query.areaId;
	if (query.minPrice !== undefined || query.maxPrice !== undefined) filter.sharePrice = { ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}), ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}) };
	const [posts, total] = await Promise.all([
		RoommatePost.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
		RoommatePost.countDocuments(filter),
	]);
	return { posts: await Promise.all(posts.map((post) => serializePost(post, renterId))), meta: { page: query.page, limit: query.limit, total } };
}

export async function getPost(id: string, viewerId?: string) {
	await closeStalePosts();
	const post = await RoommatePost.findOne({ _id: id, deletedAt: null }).lean();
	if (!post) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bài ở ghép');
	return serializePost(post, viewerId);
}

async function ownedPost(renterId: string, postId: string) {
	const post = await RoommatePost.findOne({ _id: postId, authorId: renterId, deletedAt: null });
	if (!post) throw new AppError(403, 'NOT_OWNER', 'Bạn không có quyền thay đổi bài ở ghép này');
	return post;
}

export async function updatePost(renterId: string, postId: string, input: Record<string, unknown>) {
	const post = await ownedPost(renterId, postId);
	Object.assign(post, postInput({
		title: input.title ?? post.title,
		description: input.description ?? post.description,
		images: input.images ?? post.images,
		sharePrice: input.sharePrice ?? post.sharePrice,
		slotsNeeded: input.slotsNeeded ?? post.slotsNeeded,
		requirements: input.requirements ?? post.requirements,
	}));
	await post.save();
	return serializePost(post.toObject(), renterId);
}

export async function closePost(renterId: string, postId: string, status: 'filled' | 'closed') {
	const post = await ownedPost(renterId, postId);
	post.status = status;
	await post.save();
	return serializePost(post.toObject(), renterId);
}

export async function deletePost(renterId: string, postId: string) {
	const post = await ownedPost(renterId, postId);
	post.deletedAt = new Date();
	post.status = 'closed';
	await post.save();
	return { deleted: true };
}

export async function listMyPosts(renterId: string) {
	await closeStalePosts();
	const posts = await RoommatePost.find({ authorId: renterId, deletedAt: null }).sort({ updatedAt: -1 }).lean();
	return Promise.all(posts.map((post) => serializePost(post, renterId)));
}

export async function toggleLike(renterId: string, postId: string) {
	const post = await RoommatePost.findOne({ _id: postId, deletedAt: null });
	if (!post) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bài ở ghép');
	if (post.status !== 'looking') throw new AppError(409, 'POST_CLOSED', 'Bài đã đóng và không nhận lượt thích mới');
	const existing = await Like.findOneAndDelete({ postId, userId: renterId });
	if (existing) {
		const updated = await RoommatePost.findOneAndUpdate({ _id: postId }, { $inc: { likeCount: -1 } }, { new: true, timestamps: false });
		return { liked: false, likeCount: Math.max(0, updated?.likeCount ?? 0) };
	}
	try {
		await Like.create({ postId, userId: renterId });
	} catch (error: unknown) {
		if (typeof error === 'object' && error && 'code' in error && error.code === 11000) {
			const current = await RoommatePost.findById(postId).select('likeCount').lean();
			return { liked: true, likeCount: current?.likeCount ?? post.likeCount };
		}
		throw error;
	}
	const updated = await RoommatePost.findOneAndUpdate({ _id: postId }, { $inc: { likeCount: 1 } }, { new: true, timestamps: false });
	const likeCount = updated?.likeCount ?? post.likeCount + 1;
	if (String(post.authorId) !== renterId) {
		const notification = await Notification.findOneAndUpdate(
			{ userId: post.authorId, type: 'post_liked', refType: 'roommate', refId: post._id, read: false },
			{ $set: { message: `${likeCount} người đã thích bài ở ghép của bạn.` } },
			{ new: true },
		) ?? await createNotification({ userId: post.authorId, type: 'post_liked', message: 'Có người thích bài ở ghép của bạn.', refType: 'roommate', refId: post._id });
		await publishNotification(notification);
	}
	return { liked: true, likeCount };
}

export async function listComments(postId: string) {
	const comments = await Comment.find({ postId, hidden: false, deletedAt: null }).sort({ createdAt: 1 }).lean();
	const roots = comments.filter((comment) => !comment.parentId);
	return Promise.all(roots.map(async (root) => {
		const [author, replies] = await Promise.all([
			User.findById(root.authorId).select('name').lean(),
			Promise.all(comments.filter((comment) => String(comment.parentId) === String(root._id)).map(async (reply) => {
				const replyAuthor = await User.findById(reply.authorId).select('name').lean();
				return { ...reply, author: replyAuthor ? { _id: String(replyAuthor._id), name: replyAuthor.name } : null };
			})),
		]);
		return { ...root, author: author ? { _id: String(author._id), name: author.name } : null, replies };
	}));
}

export async function addComment(authorId: string, postId: string, content: string, parentId?: string) {
	const post = await RoommatePost.findOne({ _id: postId, deletedAt: null });
	if (!post) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy bài ở ghép');
	if (post.status !== 'looking') throw new AppError(409, 'POST_CLOSED', 'Bài đã đóng và không nhận bình luận mới');
	if (parentId) {
		const parent = await Comment.findOne({ _id: parentId, postId, parentId: null, deletedAt: null, hidden: false }).select('authorId').lean();
		if (!parent) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Chỉ có thể trả lời bình luận gốc');
	}
	const [comment] = await Comment.create([{ postId, authorId, content, parentId: parentId ?? null }]);
	await RoommatePost.updateOne({ _id: postId }, { $inc: { commentCount: 1 } }, { timestamps: false });
	const notifyIds = new Set<string>();
	if (String(post.authorId) !== authorId) notifyIds.add(String(post.authorId));
	if (parentId) {
		const parent = await Comment.findById(parentId).select('authorId').lean();
		if (parent && String(parent.authorId) !== authorId) notifyIds.add(String(parent.authorId));
	}
	for (const userId of notifyIds) {
		const isReply = Boolean(parentId);
		const notification = await createNotification({ userId, type: isReply ? 'comment_replied' : 'post_commented', message: isReply ? 'Có người trả lời bình luận của bạn.' : 'Có bình luận mới trên bài ở ghép của bạn.', refType: 'roommate', refId: post._id });
		await publishNotification(notification);
	}
	return comment.toObject();
}

export async function updateComment(authorId: string, commentId: string, content?: string) {
	const comment = await Comment.findOne({ _id: commentId, authorId, deletedAt: null });
	if (!comment) throw new AppError(403, 'NOT_OWNER', 'Bạn không có quyền thay đổi bình luận này');
	if (content !== undefined) comment.content = content;
	else {
		const deletedAt = new Date();
		comment.deletedAt = deletedAt;
		let removedCount = 1;
		if (!comment.parentId) {
			const replies = await Comment.updateMany({ parentId: comment._id, deletedAt: null }, { $set: { deletedAt } });
			removedCount += replies.modifiedCount;
		}
		const post = await RoommatePost.findById(comment.postId).select('commentCount').lean();
		if (post) await RoommatePost.updateOne({ _id: comment.postId }, { $set: { commentCount: Math.max(0, post.commentCount - removedCount) } }, { timestamps: false });
	}
	await comment.save();
	return comment.toObject();
}

export async function getMyTenancyState(renterId: string) {
	await Tenancy.updateMany({ renterId, status: 'pending', invitedAt: { $lt: new Date(Date.now() - TENANCY_TTL_MS) } }, { $set: { status: 'expired' } });
	const tenancies = await Tenancy.find({ renterId, status: { $in: ['pending', 'active'] } }).sort({ respondedAt: -1, invitedAt: -1 }).populate({ path: 'listingId', select: 'title address area areaId images' }).lean();
	return {
		pending: tenancies.filter((item) => item.status === 'pending').length,
		active: await Promise.all(tenancies.filter((item) => item.status === 'active').map(async (item) => {
			const listing = item.listingId as unknown as { _id: Types.ObjectId; title: string; address?: string; area?: number; areaId?: Types.ObjectId; images?: Array<{ url: string }> };
			const area = listing.areaId ? await Area.findById(listing.areaId).select('name').lean() : null;
			return { tenancyId: String(item._id), listingId: String(listing._id), title: listing.title, address: listing.address ?? '', area: area?.name ?? '', thumbnail: listing.images?.[0]?.url ?? null };
		})),
	};
}
