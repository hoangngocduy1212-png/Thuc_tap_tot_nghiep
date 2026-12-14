import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { SELF_REGISTER_ROLES } from '../../constants/roles';
import * as controller from './saved.controller';
import { savedListingParamsSchema } from './saved.validation';

const router = Router();
const requireRenter = [requireAuth, requireRole(SELF_REGISTER_ROLES[0])];

router.get('/me/saved', ...requireRenter, controller.listMine);
router.put('/me/saved/:listingId', ...requireRenter, validate({ params: savedListingParamsSchema }), controller.save);
router.delete('/me/saved/:listingId', ...requireRenter, validate({ params: savedListingParamsSchema }), controller.remove);

export default router;
