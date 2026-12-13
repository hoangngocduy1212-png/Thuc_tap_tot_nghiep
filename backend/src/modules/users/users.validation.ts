import { Types } from 'mongoose';
import { z } from 'zod';
import { ADMIN_CREATED_ROLES, ROLES, USER_STATUS } from '../../constants/roles';
import { emailSchema, passwordSchema, phoneSchema } from '../auth/auth.validation';

const editablePhoneSchema = z
	.union([phoneSchema, z.literal(''), z.null()])
	.transform((value) => (value ? value : null))
	.optional();

export const updateMeSchema = z
	.object({
		name: z.string().trim().min(2, 'Tên tối thiểu 2 ký tự').max(100).optional(),
		phone: editablePhoneSchema,
	})
	.strict()
	.refine((value) => value.name !== undefined || value.phone !== undefined, {
		message: 'Cần cung cấp ít nhất một trường để cập nhật',
	});

export const changePasswordSchema = z
	.object({
		oldPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(200),
		newPassword: passwordSchema,
	})
	.refine((value) => value.oldPassword !== value.newPassword, {
		path: ['newPassword'],
		message: 'Mật khẩu mới phải khác mật khẩu hiện tại',
	});

export const adminUserListSchema = z.object({
	role: z.enum(ROLES).optional(),
	status: z.enum(USER_STATUS).optional(),
	q: z.string().trim().max(100).optional(),
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createAdminUserSchema = z.object({
	email: emailSchema,
	password: passwordSchema,
	name: z.string().trim().min(2, 'Tên tối thiểu 2 ký tự').max(100),
	role: z.enum(ADMIN_CREATED_ROLES),
});

export const userIdParamsSchema = z.object({
	id: z.string().refine((value) => Types.ObjectId.isValid(value), 'ID tài khoản không hợp lệ'),
});

export const changeUserRoleSchema = z.object({ role: z.enum(ROLES) });

export const lockUserSchema = z.object({
	reason: z.string().trim().min(1, 'Cần nhập lý do khóa tài khoản').max(1000),
});

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type AdminUserListQuery = z.infer<typeof adminUserListSchema>;
export type CreateAdminUserInput = z.infer<typeof createAdminUserSchema>;
export type ChangeUserRoleInput = z.infer<typeof changeUserRoleSchema>;
export type LockUserInput = z.infer<typeof lockUserSchema>;
