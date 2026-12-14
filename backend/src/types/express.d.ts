import type { Role } from '../constants/roles';

declare global {
  namespace Express {
    interface Request {
      /** Nội dung JWT đã xác minh (middleware authenticate). */
      auth?: { userId: string; role: Role; issuedAt?: number; authVersion?: number };
      /** Tài khoản đọc từ DB ở mỗi yêu cầu (middleware checkAccountStatus). Vai trò lấy từ đây, không lấy từ JWT. */
      user?: {
        id: string;
        email: string;
        name: string;
        role: Role;
        status: string;
        emailVerified: boolean;
      };
    }
  }
}

export {};
