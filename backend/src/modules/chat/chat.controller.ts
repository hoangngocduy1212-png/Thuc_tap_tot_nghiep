import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './chat.service';

export const openByListing = asyncHandler(async (req, res) => {
  const conversation = await service.openLandlordConversation(req.user!.id, req.params.id);
  sendSuccess(res, { conversationId: String(conversation._id), conversation }, { status: 201 });
});

export const openByBody = asyncHandler(async (req, res) => {
  const body = req.body as { listingId: string };
  const conversation = await service.openLandlordConversation(req.user!.id, body.listingId);
  sendSuccess(res, { conversationId: String(conversation._id), conversation }, { status: 201 });
});

export const list = asyncHandler(async (req, res) => {
  const type = typeof req.query.type === 'string' ? req.query.type : undefined;
  sendSuccess(res, { conversations: await service.listConversations(req.user!.id, type) });
});

export const messages = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { before?: string; limit: number };
  sendSuccess(res, { messages: await service.getMessages(req.params.id, req.user!.id, query.before, query.limit) });
});

export const send = asyncHandler(async (req, res) => {
  const message = await service.sendMessage(req.params.id, req.user!.id, (req.body as { content: string }).content);
  sendSuccess(res, { message }, { status: 201 });
});
