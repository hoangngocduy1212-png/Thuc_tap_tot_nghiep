import { Schema, model, InferSchemaType } from 'mongoose';
import { ROLES, USER_STATUS } from '../../constants/roles';

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false }, // không trả ra API
    role: { type: String, enum: ROLES, required: true, default: 'renter' },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true }, // chỉ hiện khi người xem đã đăng nhập
    emailVerified: { type: Boolean, default: false },
    status: { type: String, enum: USER_STATUS, default: 'active', index: true }, // kiểm tra ở mỗi yêu cầu
    authVersion: { type: Number, default: 0, select: false },
    emailVerifyTokenHash: { type: String, select: false },
    emailVerifyExpiresAt: { type: Date, select: false },
    resetPasswordTokenHash: { type: String, select: false },
    resetPasswordExpiresAt: { type: Date, select: false },
    passwordChangedAt: { type: Date, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'users' },
);

export type IUser = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
