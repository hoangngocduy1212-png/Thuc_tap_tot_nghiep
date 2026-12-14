import { Router } from 'express';
import { optionalAuth } from '../../middlewares/auth';
import { searchLimiter } from '../../middlewares/rateLimiter';
import { validate } from '../../middlewares/validate';
import * as controller from './search.controller';
import { aiSearchSchema } from './search.validation';

const router = Router();

router.post('/search/ai', optionalAuth, searchLimiter, validate({ body: aiSearchSchema }), controller.searchAi);

export default router;
