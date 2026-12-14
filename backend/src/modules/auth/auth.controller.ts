import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as authService from './auth.service';

export const register = asyncHandler(async (req, res) => {
  const { token, user } = await authService.register(req.body);
  sendSuccess(
    res,
    {
      token,
      user,
      message: 'Đăng ký thành công. Bạn đã được đăng nhập.',
    },
    { status: 201 },
  );
});

export const verifyEmail = asyncHandler(async (req, res) => {
  await authService.verifyEmail(req.body.token);
  sendSuccess(res, { verified: true });
});

export const resendVerification = asyncHandler(async (req, res) => {
  await authService.resendVerification(req.body.email);
  sendSuccess(res, { message: 'Nếu email đã đăng ký và chưa xác thực, chúng tôi đã gửi lại liên kết xác thực.' });
});

export const login = asyncHandler(async (req, res) => {
  sendSuccess(res, await authService.login(req.body));
});

export const me = asyncHandler(async (req, res) => {
  sendSuccess(res, { user: await authService.getMe(req.user!.id) });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await authService.forgotPassword(req.body);
  sendSuccess(res, { message: 'Nếu email tồn tại trong hệ thống, chúng tôi đã gửi liên kết đặt lại mật khẩu.' });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body);
  sendSuccess(res, { changed: true });
});
