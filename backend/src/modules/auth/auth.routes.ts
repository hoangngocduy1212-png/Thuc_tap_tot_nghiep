import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { authLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import * as controller from './auth.controller';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from './auth.validation';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), controller.register);
router.post('/verify-email', validate({ body: verifyEmailSchema }), controller.verifyEmail);
router.post('/resend-verification', authLimiter, validate({ body: resendVerificationSchema }), controller.resendVerification);
router.post('/login', authLimiter, validate({ body: loginSchema }), controller.login);
router.get('/me', requireAuth, controller.me);

export default router;
