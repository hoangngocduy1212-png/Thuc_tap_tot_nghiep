import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { SELF_REGISTER_ROLES, LANDLORD_ROLE } from '../../constants/roles';
import { ERROR_CODES } from '../../constants/errorCodes';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { AppError } from '../../utils/appError';
import * as controller from './uploads.controller';
import { uploadPublicIdParamsSchema, uploadSignatureQuerySchema } from './uploads.validation';

const signatureLimiter = rateLimit({
	windowMs: 60 * 60 * 1000,
	limit: 20,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req) => req.user!.id,
	skip: () => env.NODE_ENV === 'test',
	handler: (_req, _res, next) => next(new AppError(429, ERROR_CODES.RATE_LIMITED, 'Đã vượt giới hạn chữ ký tải ảnh')),
});

const router = Router();
const uploadRoles = [LANDLORD_ROLE, SELF_REGISTER_ROLES[0]] as const;

router.get('/uploads/signature', requireAuth, requireRole(...uploadRoles), signatureLimiter, validate({ query: uploadSignatureQuerySchema }), controller.signature);
router.delete('/uploads/:publicId(*)', requireAuth, requireRole(...uploadRoles), validate({ params: uploadPublicIdParamsSchema }), controller.remove);

export default router;
