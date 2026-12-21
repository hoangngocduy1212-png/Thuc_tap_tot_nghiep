import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './chat.service';

export const openByListing = asyncHandler(async (req, res) => {
  const result = await service.openLandlordConversation(req.user!.id, req.params.id);
  sendSuccess(res, { conversationId: String(result.conversation._id), conversation: result.conversation, created: result.created }, { status: result.created ? 201 : 200 });
});

export const openByBody = asyncHandler(async (req, res) => {
  const body = req.body as { listingId: string };
  const result = await service.openLandlordConversation(req.user!.id, body.listingId);
  sendSuccess(res, { conversationId: String(result.conversation._id), conversation: result.conversation, created: result.created }, { status: result.created ? 201 : 200 });
});

export const openFromAppointment = asyncHandler(async (req, res) => {
  const body = req.body as { appointmentId: string };
  const result = await service.openAppointmentConversation(req.user!.id, body.appointmentId);
  sendSuccess(res, { conversationId: String(result.conversation._id), conversation: result.conversation, created: result.created }, { status: result.created ? 201 : 200 });
});

export const list = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { type?: string; listingId?: string; page: number; limit: number };
  const result = await service.listConversations(req.user!.id, query);
  sendSuccess(res, result.conversations, { meta: result.meta });
});

export const detail = asyncHandler(async (req, res) => {
  sendSuccess(res, { conversation: await service.getConversation(req.params.id, req.user!.id) });
});

export const messages = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { before?: string; limit: number };
  sendSuccess(res, { messages: await service.getMessages(req.params.id, req.user!.id, query.before, query.limit) });
});

export const send = asyncHandler(async (req, res) => {
  const body = req.body as { content: string; clientId?: string };
  const message = await service.sendMessage(req.params.id, req.user!.id, body.content, body.clientId);
  sendSuccess(res, { message }, { status: 201 });
});

export const read = asyncHandler(async (req, res) => {
  sendSuccess(res, await service.markConversationRead(req.params.id, req.user!.id));
});
