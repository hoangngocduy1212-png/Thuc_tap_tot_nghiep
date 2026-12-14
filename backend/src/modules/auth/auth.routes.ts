import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { authLimiter, forgotPasswordEmailLimiter, forgotPasswordIpLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import * as controller from './auth.controller';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.validation';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), controller.register);
router.post('/verify-email', validate({ body: verifyEmailSchema }), controller.verifyEmail);
router.post('/resend-verification', authLimiter, validate({ body: resendVerificationSchema }), controller.resendVerification);
router.post('/login', authLimiter, validate({ body: loginSchema }), controller.login);
router.post(
  '/forgot-password',
  validate({ body: forgotPasswordSchema }),
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  controller.forgotPassword,
);
router.post('/reset-password', validate({ body: resetPasswordSchema }), controller.resetPassword);
router.get('/me', requireAuth, controller.me);

export default router;
