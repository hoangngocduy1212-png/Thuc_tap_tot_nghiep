export const ROLES = ['renter', 'landlord', 'cskh', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export const ADMIN_ROLE: Role = 'admin';
export const LANDLORD_ROLE: Role = 'landlord';

/** Vai trò được tự đăng ký. CSKH và admin do admin tạo. */
export const SELF_REGISTER_ROLES = ['renter', 'landlord'] as const;
export const ADMIN_CREATED_ROLES = ['cskh', 'admin'] as const;
export type AdminCreatedRole = (typeof ADMIN_CREATED_ROLES)[number];

export const USER_STATUS = ['active', 'locked'] as const;
export type UserStatus = (typeof USER_STATUS)[number];
export const ACTIVE_USER_STATUS: UserStatus = 'active';
export const LOCKED_USER_STATUS: UserStatus = 'locked';
