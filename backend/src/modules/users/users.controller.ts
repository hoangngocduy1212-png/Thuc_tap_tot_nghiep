import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as usersService from './users.service';
import type { AdminUserListQuery } from './users.validation';

export const updateMe = asyncHandler(async (req, res) => {
	sendSuccess(res, { user: await usersService.updateMe(req.user!.id, req.body) });
});

export const changePassword = asyncHandler(async (req, res) => {
	await usersService.changePassword(req.user!.id, req.body);
	sendSuccess(res, { changed: true });
});

export const listAdminUsers = asyncHandler(async (req, res) => {
	const result = await usersService.listAdminUsers(req.query as unknown as AdminUserListQuery);
	sendSuccess(res, { users: result.users }, { meta: result.meta });
});

export const createAdminUser = asyncHandler(async (req, res) => {
	const user = await usersService.createAdminUser(req.user!.id, req.body);
	sendSuccess(res, { user }, { status: 201 });
});

export const changeUserRole = asyncHandler(async (req, res) => {
	const user = await usersService.changeUserRole(req.user!.id, req.params.id, req.body);
	sendSuccess(res, { user });
});

export const lockUser = asyncHandler(async (req, res) => {
	const user = await usersService.lockUser(req.user!.id, req.params.id, req.body);
	sendSuccess(res, { user });
});

export const unlockUser = asyncHandler(async (req, res) => {
	const user = await usersService.unlockUser(req.user!.id, req.params.id);
	sendSuccess(res, { user });
});
