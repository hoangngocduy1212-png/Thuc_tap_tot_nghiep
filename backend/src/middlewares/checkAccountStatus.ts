import { ERROR_CODES } from '../constants/errorCodes';
import { User } from '../modules/users/user.model';
import { AppError } from '../utils/appError';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Đọc tài khoản từ DB ở MỖI yêu cầu (luồng 7.1): tài khoản bị khóa thì JWT cũ cũng bị từ chối,
 * và vai trò luôn là vai trò hiện tại trong DB chứ không phải vai trò lúc cấp token.
 */
export const checkAccountStatus = asyncHandler(async (req, _res, next) => {
  if (!req.auth) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Bạn cần đăng nhập');

  const user = await User.findById(req.auth.userId)
    .select('email name role status emailVerified')
    .lean();
  if (!user) throw new AppError(401, ERROR_CODES.UNAUTHORIZED, 'Tài khoản không tồn tại');
  if (user.status === 'locked') {
    throw new AppError(403, ERROR_CODES.ACCOUNT_LOCKED, 'Tài khoản đã bị khóa. Vui lòng liên hệ email hỗ trợ');
  }

  req.user = {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
  };
  next();
});
