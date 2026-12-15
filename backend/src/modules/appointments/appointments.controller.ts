import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as service from './appointments.service';

export const getSlots = asyncHandler(async (req, res) => {
  const slots = await service.getSlots(req.params.id, (req.query as { date: string }).date);
  sendSuccess(res, { slots });
});

export const create = asyncHandler(async (req, res) => {
  const body = req.body as { listingId: string; time: string; note?: string };
  const appointment = await service.createAppointment(req.user!.id, body.listingId, body.time, body.note);
  sendSuccess(res, { appointment }, { status: 201 });
});

export const listMine = asyncHandler(async (req, res) => {
  const result = await service.listMyAppointments(req.user!.id, req.query as never);
  sendSuccess(res, { appointments: result.appointments }, { meta: result.meta });
});

export const listLandlord = asyncHandler(async (req, res) => {
  const result = await service.listLandlordAppointments(req.user!.id, req.query as never);
  sendSuccess(res, { appointments: result.appointments }, { meta: result.meta });
});

export const getOne = asyncHandler(async (req, res) => {
  sendSuccess(res, { appointment: await service.getAppointment(req.user!.id, req.user!.role, req.params.id) });
});

export const confirm = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.confirmAppointment(req.user!.id, req.params.id) }));
export const reject = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.rejectAppointment(req.user!.id, req.params.id) }));
export const complete = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.completeAppointment(req.user!.id, req.params.id) }));
export const noShow = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.noShowAppointment(req.user!.id, req.params.id) }));
export const arrived = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.arrivedAppointment(req.user!.id, req.params.id) }));

export const counter = asyncHandler(async (req, res) => {
  const appointment = await service.counterAppointment(req.user!.id, req.params.id, (req.body as { proposedTime: string }).proposedTime);
  sendSuccess(res, { appointment });
});

export const acceptCounter = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.acceptCounter(req.user!.id, req.params.id) }));
export const cancel = asyncHandler(async (req, res) => sendSuccess(res, { appointment: await service.cancelAppointment(req.user!.id, req.params.id) }));
