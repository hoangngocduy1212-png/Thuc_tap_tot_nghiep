import bcrypt from 'bcryptjs';
import type { ClientSession, Types } from 'mongoose';
import { ACTIVE_USER_STATUS, ADMIN_ROLE, LANDLORD_ROLE, LOCKED_USER_STATUS } from '../../constants/roles';
import { ERROR_CODES } from '../../constants/errorCodes';
import { withTransaction } from '../../utils/transaction';
import { AppError } from '../../utils/appError';
import { phoneSchema } from '../auth/auth.validation';
import { AuditLog } from '../audit/auditLog.model';
import { AdminGuard } from './adminGuard.model';
import { User } from './user.model';
import type {
	AdminUserListQuery,
	ChangePasswordInput,
	ChangeUserRoleInput,
	CreateAdminUserInput,
	LockUserInput,
	UpdateMeInput,
} from './users.validation';

const BCRYPT_COST = 10;
const ADMIN_GUARD_ID = 'admin-roster';

interface PublicUserSource {
	_id: Types.ObjectId;
	email: string;
	name: string;
	phone?: string | null;
	role: string;
	status: string;
	emailVerified: boolean;
	createdAt?: Date;
}

function toPublicUser(user: PublicUserSource) {
	return {
		id: String(user._id),
		email: user.email,
		name: user.name,
		phone: user.phone ?? null,
		role: user.role,
		status: user.status,
		emailVerified: user.emailVerified,
		createdAt: user.createdAt,
	};
}

function isDuplicateKeyError(error: unknown): boolean {
	return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

async function ensureAdminGuard(): Promise<void> {
	try {
		await AdminGuard.updateOne(
			{ _id: ADMIN_GUARD_ID },
			{ $setOnInsert: { version: 0 } },
			{ upsert: true },
		);
	} catch (error) {
		if (!isDuplicateKeyError(error)) throw error;
	}
}

async function withAdminInvariantTransaction<T>(
	actorId: string,
	work: (session: ClientSession) => Promise<T>,
): Promise<T> {
	await ensureAdminGuard();
	return withTransaction(async (session) => {
		const guard = await AdminGuard.updateOne(
			{ _id: ADMIN_GUARD_ID },
			{ $inc: { version: 1 } },
			{ session },
		);
		if (guard.matchedCount !== 1) {
			throw new AppError(500, ERROR_CODES.INTERNAL_ERROR, 'Không thể xác nhận trạng thái quản trị');
		}

		const actor = await User.findById(actorId).session(session);
		if (!actor) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Tài khoản không tồn tại');
		if (actor.status === LOCKED_USER_STATUS) {
			throw new AppError(403, ERROR_CODES.ACCOUNT_LOCKED, 'Tài khoản đã bị khóa');
		}
		if (actor.role !== ADMIN_ROLE) {
			throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Bạn không có quyền thực hiện thao tác này');
		}

		return work(session);
	});
}

export function recordAudit(
	session: ClientSession,
	entry: {
		actorId: string;
		action: string;
		targetType?: string;
		targetId: Types.ObjectId;
		reason: string;
		before: unknown;
		after: unknown;
	},
): Promise<unknown> {
	return AuditLog.create(
		[
			{
				actorId: entry.actorId,
				action: entry.action,
				targetType: entry.targetType ?? 'user',
				targetId: entry.targetId,
				detail: { reason: entry.reason, before: entry.before, after: entry.after },
			},
		],
		{ session },
	);
}

export async function updateMe(userId: string, input: UpdateMeInput) {
	const user = await User.findById(userId);
	if (!user) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Tài khoản không tồn tại');

	const finalPhone = input.phone === undefined ? user.phone : input.phone;
	if (user.role === LANDLORD_ROLE && (typeof finalPhone !== 'string' || !phoneSchema.safeParse(finalPhone).success)) {
		throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Chủ trọ phải có số điện thoại hợp lệ');
	}

	if (input.name !== undefined) user.name = input.name;
	if (input.phone !== undefined) user.phone = input.phone ?? undefined;
	await user.save();
	return toPublicUser(user);
}

export async function changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
	const user = await User.findById(userId).select('+passwordHash');
	if (!user) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Tài khoản không tồn tại');

	if (!(await bcrypt.compare(input.oldPassword, user.passwordHash))) {
		throw new AppError(401, ERROR_CODES.INVALID_CREDENTIALS, 'Mật khẩu hiện tại không đúng');
	}
	if (input.oldPassword === input.newPassword) {
		throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Mật khẩu mới phải khác mật khẩu hiện tại');
	}

	user.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_COST);
	user.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
	user.authVersion = (user.authVersion ?? 0) + 1;
	await user.save();
}

export async function listAdminUsers(input: AdminUserListQuery) {
	const filter: Record<string, unknown> = {};
	if (input.role) filter.role = input.role;
	if (input.status) filter.status = input.status;
	if (input.q) {
		const escapedQuery = input.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		filter.$or = [
			{ email: { $regex: escapedQuery, $options: 'i' } },
			{ name: { $regex: escapedQuery, $options: 'i' } },
		];
	}

	const skip = (input.page - 1) * input.limit;
	const [users, total] = await Promise.all([
		User.find(filter)
			.select('email name phone role status emailVerified createdAt')
			.sort({ createdAt: -1, _id: 1 })
			.skip(skip)
			.limit(input.limit)
			.lean(),
		User.countDocuments(filter),
	]);

	return {
		users: users.map((user) => toPublicUser(user)),
		meta: { page: input.page, limit: input.limit, total },
	};
}

export async function createAdminUser(actorId: string, input: CreateAdminUserInput) {
	try {
		return await withAdminInvariantTransaction(actorId, async (session) => {
			const [user] = await User.create(
				[
					{
						email: input.email,
						passwordHash: await bcrypt.hash(input.password, BCRYPT_COST),
						name: input.name,
						role: input.role,
						status: ACTIVE_USER_STATUS,
						emailVerified: true,
					},
				],
				{ session },
			);

			await recordAudit(session, {
				actorId,
				action: 'create_user',
				targetId: user._id,
				reason: 'Tài khoản được tạo bởi quản trị viên',
				before: null,
				after: {
					email: user.email,
					name: user.name,
					role: user.role,
					status: user.status,
					emailVerified: user.emailVerified,
				},
			});
			return toPublicUser(user);
		});
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			throw new AppError(409, ERROR_CODES.EMAIL_ALREADY_EXISTS, 'Email này đã được đăng ký');
		}
		throw error;
	}
}

export async function changeUserRole(actorId: string, targetId: string, input: ChangeUserRoleInput) {
	return withAdminInvariantTransaction(actorId, async (session) => {
		const user = await User.findById(targetId).session(session);
		if (!user) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tài khoản');
		if (targetId === actorId && input.role !== ADMIN_ROLE) {
			throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Không thể tự hạ quyền quản trị của chính mình');
		}

		if (user.role === ADMIN_ROLE && input.role !== ADMIN_ROLE) {
			const remainingAdmins = await User.countDocuments({
				_id: { $ne: user._id },
				role: ADMIN_ROLE,
				status: ACTIVE_USER_STATUS,
			}).session(session);
			if (remainingAdmins === 0) {
				throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Không thể hạ quyền admin cuối cùng');
			}
		}

		const before = { role: user.role };
		user.role = input.role;
		await user.save({ session });
		await recordAudit(session, {
			actorId,
			action: 'change_role',
			targetId: user._id,
			reason: 'Vai trò được thay đổi bởi quản trị viên',
			before,
			after: { role: user.role },
		});
		return toPublicUser(user);
	});
}

export async function lockListingsOfUser(userId: Types.ObjectId, session: ClientSession): Promise<void> {
	void userId;
	void session;
	// TODO(listings): chuyển tin approved/hidden của chủ trọ sang locked với lockReason="account".
}

export async function unlockListingsOfUser(userId: Types.ObjectId, session: ClientSession): Promise<void> {
	void userId;
	void session;
	// TODO(listings): chuyển tin lockReason="account" về hidden; giữ nguyên tin lockReason="violation".
}

export async function lockUser(actorId: string, targetId: string, input: LockUserInput) {
	return withAdminInvariantTransaction(actorId, async (session) => {
		if (targetId === actorId) {
			throw new AppError(403, ERROR_CODES.FORBIDDEN_ROLE, 'Không thể khóa tài khoản của chính mình');
		}
		const user = await User.findById(targetId).session(session);
		if (!user) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tài khoản');

		if (user.role === ADMIN_ROLE && user.status === ACTIVE_USER_STATUS) {
			const remainingAdmins = await User.countDocuments({
				_id: { $ne: user._id },
				role: ADMIN_ROLE,
				status: ACTIVE_USER_STATUS,
			}).session(session);
			if (remainingAdmins === 0) {
				throw new AppError(422, ERROR_CODES.INVALID_STATE_TRANSITION, 'Không thể khóa admin cuối cùng');
			}
		}

		const before = { status: user.status };
		user.status = LOCKED_USER_STATUS;
		await user.save({ session });
		await lockListingsOfUser(user._id, session);
		await recordAudit(session, {
			actorId,
			action: 'lock_user',
			targetId: user._id,
			reason: input.reason,
			before,
			after: { status: user.status },
		});
		return toPublicUser(user);
	});
}

export async function unlockUser(actorId: string, targetId: string) {
	return withAdminInvariantTransaction(actorId, async (session) => {
		const user = await User.findById(targetId).session(session);
		if (!user) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Không tìm thấy tài khoản');

		const before = { status: user.status };
		user.status = ACTIVE_USER_STATUS;
		await user.save({ session });
		await unlockListingsOfUser(user._id, session);
		await recordAudit(session, {
			actorId,
			action: 'unlock_user',
			targetId: user._id,
			reason: 'Tài khoản được mở khóa bởi quản trị viên',
			before,
			after: { status: user.status },
		});
		return toPublicUser(user);
	});
}
