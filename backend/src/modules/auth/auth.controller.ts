import { sendSuccess } from '../../utils/apiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import * as authService from './auth.service';

export const register = asyncHandler(async (req, res) => {
  const { user, emailSent } = await authService.register(req.body);
  sendSuccess(
    res,
    {
      user,
      emailSent,
      message: emailSent
        ? 'Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản.'
        : 'Đăng ký thành công nhưng chưa gửi được email xác thực. Hãy bấm "Gửi lại email".',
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
