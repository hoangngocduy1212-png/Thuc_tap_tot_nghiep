import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './roommate.service';
import * as chatService from '../chat/chat.service';

export const list = asyncHandler(async (req, res) => {
	const result = await service.listPosts(req.user?.id, req.query as unknown as { areaId?: string; minPrice?: number; maxPrice?: number; page: number; limit: number });
	sendSuccess(res, result.posts, { meta: result.meta });
});

export const detail = asyncHandler(async (req, res) => {
	sendSuccess(res, { post: await service.getPost(req.params.id, req.user?.id) });
});

export const create = asyncHandler(async (req, res) => {
	sendSuccess(res, { post: await service.createPost(req.user!.id, req.body) }, { status: 201 });
});

export const update = asyncHandler(async (req, res) => {
	sendSuccess(res, { post: await service.updatePost(req.user!.id, req.params.id, req.body) });
});

export const close = asyncHandler(async (req, res) => {
	sendSuccess(res, { post: await service.closePost(req.user!.id, req.params.id, req.body.status) });
});

export const remove = asyncHandler(async (req, res) => {
	sendSuccess(res, await service.deletePost(req.user!.id, req.params.id));
});

export const listMine = asyncHandler(async (req, res) => {
	sendSuccess(res, { posts: await service.listMyPosts(req.user!.id) });
});

export const eligibility = asyncHandler(async (req, res) => {
	sendSuccess(res, await service.getMyTenancyState(req.user!.id));
});

export const openConversation = asyncHandler(async (req, res) => {
	const result = await chatService.openRoommateConversation(req.user!.id, req.params.id);
	sendSuccess(res, { conversationId: String(result.conversation._id), conversation: result.conversation, created: result.created }, { status: result.created ? 201 : 200 });
});

export const like = asyncHandler(async (req, res) => {
	sendSuccess(res, await service.toggleLike(req.user!.id, req.params.id));
});

export const comments = asyncHandler(async (req, res) => {
	sendSuccess(res, { comments: await service.listComments(req.params.id) });
});

export const addComment = asyncHandler(async (req, res) => {
	sendSuccess(res, { comment: await service.addComment(req.user!.id, req.params.id, req.body.content, req.body.parentId) }, { status: 201 });
});

export const updateComment = asyncHandler(async (req, res) => {
	sendSuccess(res, { comment: await service.updateComment(req.user!.id, req.params.id, req.body.content) });
});

export const deleteComment = asyncHandler(async (req, res) => {
	sendSuccess(res, { comment: await service.updateComment(req.user!.id, req.params.id) });
});
