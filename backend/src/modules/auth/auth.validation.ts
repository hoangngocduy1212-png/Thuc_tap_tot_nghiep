import { z } from 'zod';
import { SELF_REGISTER_ROLES } from '../../constants/roles';

export const emailSchema = z.string().trim().toLowerCase().email('Email không hợp lệ').max(254);

// bcrypt chỉ dùng tối đa 72 byte đầu của mật khẩu nên giới hạn 72 ký tự
export const passwordSchema = z
  .string()
  .min(8, 'Mật khẩu tối thiểu 8 ký tự')
  .max(72, 'Mật khẩu tối đa 72 ký tự')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Mật khẩu cần có cả chữ và số');

// Số điện thoại Việt Nam: 0xxxxxxxxx hoặc +84xxxxxxxxx (bỏ khoảng trắng, dấu chấm, dấu gạch)
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s.-]/g, ''))
  .refine((v) => /^(0|\+84)\d{9}$/.test(v), 'Số điện thoại không hợp lệ');

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: z.string().trim().min(2, 'Tên tối thiểu 2 ký tự').max(100),
    phone: phoneSchema.optional(),
    role: z.enum(SELF_REGISTER_ROLES, {
      errorMap: () => ({ message: 'Vai trò phải là renter hoặc landlord' }),
    }),
  })
  .superRefine((data, ctx) => {
    // Chủ trọ cần số điện thoại vì người thuê đã đăng nhập sẽ bấm "Gọi"
    if (data.role === 'landlord' && !data.phone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message: 'Chủ trọ cần nhập số điện thoại' });
    }
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(200),
});

export const verifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Mã xác thực không hợp lệ'),
});

export const resendVerificationSchema = z.object({ email: emailSchema });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, 'Mã đặt lại mật khẩu không hợp lệ'),
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
